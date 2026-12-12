import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, Download, FileText, MessageCircle, Paperclip, Search, Send, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';

const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;
const TRANSFER_CHUNK_BYTES = 4 * 1024 * 1024;
const ACCEPTED_FILES = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.gif,.webp,.zip';
const BASE_ROLE_LABELS = {
  MASTER_ADMIN: 'Master Admin',
  CEO: 'CEO',
  DIRECTOR: 'Director',
  BRANCH_ADMIN: 'Branch Admin',
  ADMIN: 'Admin',
  HR: 'HR',
};

function displayPersonName(person) {
  const fullName = String(person?.name || person?.email || 'Unnamed user').trim();
  return fullName.replace(/\s*\([^()]*\)\s*$/, '').trim() || fullName;
}

function displayPersonRole(person) {
  const role = String(person?.role || '').trim();
  if (role && !/individual access/i.test(role)) return role;
  const title = String(person?.name || '').match(/\(([^()]*)\)\s*$/)?.[1]?.trim();
  if (title) return title;
  const baseRole = String(person?.baseRole || '').toUpperCase();
  return BASE_ROLE_LABELS[baseRole] || baseRole.replace(/_/g, ' ').toLowerCase() || person?.email || '';
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}

function formatFileSize(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function mergeMessages(existing, incoming) {
  const messagesById = new Map();
  [...existing, ...incoming].forEach(message => messagesById.set(message._id, message));
  return [...messagesById.values()].sort((left, right) => (
    new Date(left.createdAt || 0) - new Date(right.createdAt || 0)
    || String(left._id).localeCompare(String(right._id))
  ));
}

function PersonAvatar({ person, sizeClassName }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const personId = person?._id || person?.id;
  const initials = displayPersonName(person).charAt(0);

  useEffect(() => setPhotoFailed(false), [personId]);

  return <span className={`relative flex ${sizeClassName} shrink-0 items-center justify-center overflow-hidden rounded-full bg-sky-100 font-bold uppercase text-sky-800`}>
    {initials}
    {personId && !photoFailed && <img
      src={`/api/chat/users/${encodeURIComponent(personId)}/photo`}
      alt=""
      aria-hidden="true"
      loading="lazy"
      onError={() => setPhotoFailed(true)}
      className="absolute inset-0 h-full w-full object-cover"
    />}
  </span>;
}

export default function Chat() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [selectedConversationId, setSelectedConversationId] = useState('');
  const [selectedPartner, setSelectedPartner] = useState(null);
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [downloadingAttachmentUrl, setDownloadingAttachmentUrl] = useState('');
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [error, setError] = useState('');
  const [mobileView, setMobileView] = useState('list');
  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);
  const skipNextAutoScrollRef = useRef(false);
  const hasLoadedOlderMessagesRef = useRef(false);

  const loadConversations = useCallback(async () => {
    const response = await axios.get('/api/chat/conversations', { withCredentials: true });
    setConversations(Array.isArray(response.data) ? response.data : []);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      axios.get('/api/chat/users', { withCredentials: true }),
      axios.get('/api/chat/conversations', { withCredentials: true }),
    ]).then(([userResponse, conversationResponse]) => {
      if (!active) return;
      setUsers(Array.isArray(userResponse.data) ? userResponse.data : []);
      setConversations(Array.isArray(conversationResponse.data) ? conversationResponse.data : []);
      setError('');
    }).catch(err => {
      if (active) setError(err.response?.data?.detail || 'Could not load staff chat. Please refresh and try again.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      loadConversations().catch(() => {});
    }, 5000);
    return () => window.clearInterval(interval);
  }, [loadConversations]);

  useEffect(() => {
    if (!selectedConversationId) {
      setMessages([]);
      setHasOlderMessages(false);
      hasLoadedOlderMessagesRef.current = false;
      return undefined;
    }
    let active = true;
    let firstLoad = true;
    setMessages([]);
    setHasOlderMessages(false);
    hasLoadedOlderMessagesRef.current = false;
    const loadMessages = async () => {
      try {
        const response = await axios.get(`/api/chat/conversations/${selectedConversationId}/messages`, { withCredentials: true });
        if (active) {
          const pageMessages = Array.isArray(response.data) ? response.data : response.data?.messages || [];
          setMessages(current => mergeMessages(current, pageMessages));
          if (firstLoad || !hasLoadedOlderMessagesRef.current) setHasOlderMessages(Boolean(response.data?.hasMore));
          setError('');
          window.dispatchEvent(new Event('chat:updated'));
        }
      } catch (err) {
        if (active) setError(err.response?.data?.detail || 'Could not load this conversation.');
      } finally {
        if (active && firstLoad) setMessagesLoading(false);
        firstLoad = false;
      }
    };
    setMessagesLoading(true);
    loadMessages();
    const interval = window.setInterval(loadMessages, 3500);
    return () => { active = false; window.clearInterval(interval); };
  }, [selectedConversationId]);

  useEffect(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedConversationId]);

  const conversationByUser = useMemo(() => {
    const map = new Map();
    conversations.forEach(conversation => {
      if (conversation.partner?._id) map.set(String(conversation.partner._id), conversation);
    });
    return map;
  }, [conversations]);

  const visibleUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...users]
      .filter(person => !term || `${person.name} ${person.email} ${person.role}`.toLowerCase().includes(term))
      .sort((left, right) => {
        const leftConversation = conversationByUser.get(String(left._id));
        const rightConversation = conversationByUser.get(String(right._id));
        if (leftConversation && rightConversation) return new Date(rightConversation.updatedAt || 0) - new Date(leftConversation.updatedAt || 0);
        if (leftConversation) return -1;
        if (rightConversation) return 1;
        return String(left.name || '').localeCompare(String(right.name || ''));
      });
  }, [users, search, conversationByUser]);

  const chooseUser = async person => {
    setError('');
    setSelectedPartner(person);
    setMobileView('thread');
    const existing = conversationByUser.get(String(person._id));
    if (existing) {
      setSelectedConversationId(existing._id);
      return;
    }
    try {
      const response = await axios.post('/api/chat/conversations', { recipientId: person._id }, { withCredentials: true });
      setSelectedConversationId(response.data._id);
      await loadConversations();
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not start this conversation.');
    }
  };

  const chooseConversation = conversation => {
    setSelectedPartner(conversation.partner);
    setSelectedConversationId(conversation._id);
    setMobileView('thread');
    setError('');
  };

  const loadOlderMessages = async () => {
    if (!selectedConversationId || !hasOlderMessages || loadingOlderMessages || !messages.length) return;
    setLoadingOlderMessages(true);
    setError('');
    try {
      const response = await axios.get(`/api/chat/conversations/${selectedConversationId}/messages`, {
        params: { before: messages[0]._id },
        withCredentials: true,
      });
      const olderMessages = response.data?.messages || [];
      if (olderMessages.length) {
        hasLoadedOlderMessagesRef.current = true;
        skipNextAutoScrollRef.current = true;
        setMessages(current => mergeMessages(olderMessages, current));
      }
      setHasOlderMessages(Boolean(response.data?.hasMore));
    } catch (err) {
      setError(err.response?.data?.detail || 'Older chat messages could not be loaded.');
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  const handleFileChange = event => {
    const file = event.target.files?.[0] || null;
    if (file && file.size > MAX_ATTACHMENT_BYTES) {
      setError('Chat files must be 50 MB or smaller.');
      event.target.value = '';
      return;
    }
    setError('');
    setSelectedFile(file);
  };

  const downloadAttachment = async attachment => {
    if (!attachment?.url || downloadingAttachmentUrl) return;
    const fileSize = Number(attachment.size || 0);
    if (fileSize <= 0) {
      setError('This attachment has no valid file size.');
      return;
    }

    setError('');
    setDownloadingAttachmentUrl(attachment.url);
    setDownloadProgress(0);
    try {
      const chunkUrl = `${attachment.url.replace(/\/attachment$/, '')}/attachment/chunk`;
      const chunks = [];
      for (let offset = 0; offset < fileSize; offset += TRANSFER_CHUNK_BYTES) {
        const response = await axios.get(chunkUrl, {
          params: { offset, size: TRANSFER_CHUNK_BYTES },
          responseType: 'blob',
          withCredentials: true,
        });
        chunks.push(response.data);
        setDownloadProgress(Math.min(100, Math.round(((offset + response.data.size) / fileSize) * 100)));
      }

      const blob = new Blob(chunks, { type: attachment.contentType || 'application/octet-stream' });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = attachment.fileName || 'shared-file';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      setError(err.response?.data?.detail || 'The shared file could not be downloaded. Please try again.');
    } finally {
      setDownloadingAttachmentUrl('');
    }
  };

  const sendMessage = async event => {
    event?.preventDefault();
    if (!selectedConversationId || sending || (!draft.trim() && !selectedFile)) return;
    setSending(true);
    setError('');
    try {
      if (selectedFile) {
        setUploadProgress(0);
        const uploadResponse = await axios.post(
          `/api/chat/conversations/${selectedConversationId}/attachments/uploads`,
          { fileName: selectedFile.name, size: selectedFile.size, contentType: selectedFile.type, text: draft },
          { withCredentials: true },
        );
        const { uploadId, chunkSize = TRANSFER_CHUNK_BYTES, chunkCount } = uploadResponse.data;
        for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
          const start = chunkIndex * chunkSize;
          const formData = new FormData();
          formData.append('chunkIndex', String(chunkIndex));
          formData.append('file', selectedFile.slice(start, Math.min(start + chunkSize, selectedFile.size)), selectedFile.name);
          await axios.post(
            `/api/chat/conversations/${selectedConversationId}/attachments/uploads/${uploadId}/chunks`,
            formData,
            { withCredentials: true },
          );
          setUploadProgress(Math.round(((chunkIndex + 1) / chunkCount) * 100));
        }
        await axios.post(
          `/api/chat/conversations/${selectedConversationId}/attachments/uploads/${uploadId}/complete`,
          {},
          { withCredentials: true },
        );
      } else {
        await axios.post(`/api/chat/conversations/${selectedConversationId}/messages`, { text: draft }, { withCredentials: true });
      }
      setDraft('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      const [messageResponse] = await Promise.all([
        axios.get(`/api/chat/conversations/${selectedConversationId}/messages`, { withCredentials: true }),
        loadConversations(),
      ]);
      const latestMessages = Array.isArray(messageResponse.data) ? messageResponse.data : messageResponse.data?.messages || [];
      setMessages(current => mergeMessages(current, latestMessages));
    } catch (err) {
      setError(err.response?.data?.detail || 'Message could not be sent. Please try again.');
    } finally {
      setSending(false);
      setUploadProgress(null);
    }
  };

  const activeConversation = conversations.find(conversation => conversation._id === selectedConversationId);
  const partner = selectedPartner || activeConversation?.partner;

  return (
    <div className="mx-auto flex h-[calc(100dvh-7.5rem)] min-h-[34rem] max-w-7xl flex-col gap-4">
      {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"><span>{error}</span><button type="button" aria-label="Dismiss message" onClick={() => setError('')}><X size={16} /></button></div>}

      <section className="grid min-h-0 flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-[19rem_minmax(0,1fr)]">
        <aside className={`${mobileView === 'thread' ? 'hidden' : 'flex'} min-h-0 flex-col border-r border-slate-200 md:flex`}>
          <div className="border-b border-slate-200 p-4">
            <h2 className="font-bold text-slate-900">Teammates</h2>
            <label className="relative mt-3 block">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search people" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {loading ? <p className="px-3 py-8 text-center text-sm text-slate-500">Loading teammates…</p> : visibleUsers.length === 0 ? <p className="px-3 py-8 text-center text-sm text-slate-500">No teammates found.</p> : visibleUsers.map(person => {
              const conversation = conversationByUser.get(String(person._id));
              const selected = conversation?._id === selectedConversationId;
              const preview = conversation?.lastMessage;
              return <button type="button" key={person._id} onClick={() => chooseUser(person)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors ${selected ? 'bg-sky-50 ring-1 ring-sky-100' : 'hover:bg-slate-50'}`}>
                <PersonAvatar person={person} sizeClassName="h-11 w-11 text-sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-semibold text-slate-900">{displayPersonName(person)}</span>{preview?.createdAt && <span className="shrink-0 text-[10px] text-slate-400">{formatTime(preview.createdAt)}</span>}</span>
                  <span className="mt-0.5 block truncate text-xs text-slate-500">{preview ? (preview.text || `📎 ${preview.attachment?.fileName || 'Shared file'}`) : displayPersonRole(person)}</span>
                </span>
                {!!conversation?.unreadCount && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-700 px-1.5 text-[10px] font-bold text-white">{conversation.unreadCount}</span>}
              </button>;
            })}
          </div>
          <div className="border-t border-slate-100 px-4 py-3 text-[11px] text-slate-400">Chat with any active CRM login · Files up to 50 MB</div>
        </aside>

        <main className={`${mobileView === 'list' ? 'hidden' : 'flex'} min-h-0 min-w-0 flex-col md:flex`}>
          {partner ? <>
            <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
              <button type="button" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden" aria-label="Back to teammates" onClick={() => setMobileView('list')}><ArrowLeft size={19} /></button>
              <PersonAvatar key={partner._id || partner.id} person={partner} sizeClassName="h-10 w-10 text-base" />
              <div className="min-w-0"><h2 className="truncate font-bold text-slate-900">{displayPersonName(partner)}</h2><p className="truncate text-xs text-slate-500">{displayPersonRole(partner)}</p></div>
            </header>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-50/70 px-3 py-5 sm:px-6">
              {hasOlderMessages && <div className="flex justify-center"><button type="button" onClick={loadOlderMessages} disabled={loadingOlderMessages} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-sky-800 shadow-sm hover:bg-sky-50 disabled:opacity-60">{loadingOlderMessages ? 'Loading older messages…' : 'Load older messages'}</button></div>}
              {messagesLoading && messages.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Loading messages…</p> : messages.length === 0 ? <div className="flex h-full min-h-48 flex-col items-center justify-center text-center"><span className="rounded-full bg-white p-4 text-sky-700 shadow-sm"><MessageCircle size={26} /></span><p className="mt-3 font-semibold text-slate-700">Start your conversation</p><p className="mt-1 text-sm text-slate-500">Send a message or share a file with {displayPersonName(partner)}.</p></div> : messages.map(message => {
                const mine = String(message.senderId) === String(user?._id || user?.id);
                return <div key={message._id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <article className={`max-w-[88%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[75%] ${mine ? 'rounded-br-md bg-sky-800 text-white' : 'rounded-bl-md border border-slate-200 bg-white text-slate-800'}`}>
                    {message.text && <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.text}</p>}
                    {message.attachment && <a href={message.attachment.url} onClick={event => { event.preventDefault(); downloadAttachment(message.attachment); }} aria-busy={downloadingAttachmentUrl === message.attachment.url} className={`mt-2 flex min-w-0 items-center gap-3 rounded-xl border p-3 ${mine ? 'border-sky-600 bg-sky-700 text-white hover:bg-sky-600' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'}`}>
                      <FileText className="h-5 w-5 shrink-0" />
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{downloadingAttachmentUrl === message.attachment.url ? `Downloading ${downloadProgress}%` : message.attachment.fileName}</span><span className={`block text-[11px] ${mine ? 'text-sky-100' : 'text-slate-500'}`}>{formatFileSize(message.attachment.size)}</span></span>
                      <Download size={17} className="shrink-0" />
                    </a>}
                    <div className={`mt-1 text-right text-[10px] ${mine ? 'text-sky-100' : 'text-slate-400'}`}>
                      {formatTime(message.createdAt)}
                      {mine && message.seenAt && <span className="ml-2 font-semibold">Seen · {formatTime(message.seenAt)}</span>}
                    </div>
                  </article>
                </div>;
              })}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={sendMessage} className="border-t border-slate-200 bg-white p-3 sm:p-4">
              {selectedFile && <div className="mb-2 flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900"><Paperclip size={14} /><span className="min-w-0 flex-1 truncate">{selectedFile.name} · {formatFileSize(selectedFile.size)}</span><button type="button" aria-label="Remove attached file" onClick={() => { setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}><X size={15} /></button></div>}
              <div className="flex items-end gap-2">
                <input ref={fileInputRef} type="file" accept={ACCEPTED_FILES} className="hidden" onChange={handleFileChange} />
                <button type="button" aria-label="Attach a file" title="Attach a file" onClick={() => fileInputRef.current?.click()} className="mb-0.5 rounded-lg border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50"><Paperclip size={19} /></button>
                <textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(event); } }} maxLength={5000} rows={2} placeholder="Write a message…" className="max-h-32 min-h-11 min-w-0 flex-1 resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
                <button type="submit" disabled={sending || (!draft.trim() && !selectedFile)} className="mb-0.5 inline-flex items-center gap-2 rounded-lg bg-sky-800 px-3 py-2.5 text-sm font-semibold text-white hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"><Send size={17} /><span className="hidden sm:inline">{sending ? 'Sending…' : 'Send'}</span></button>
              </div>
              <p className="mt-1.5 pl-11 text-[10px] text-slate-400">Enter to send · Shift+Enter for a new line · PDF, images and other files up to 50 MB</p>
            </form>
          </> : <div className="flex h-full min-h-80 flex-col items-center justify-center px-6 text-center">
            <span className="rounded-full bg-sky-50 p-5 text-sky-700"><MessageCircle size={30} /></span>
            <h2 className="mt-4 text-lg font-bold text-slate-800">Your team chat</h2>
            <p className="mt-1 max-w-sm text-sm text-slate-500">Choose a teammate to start a private conversation. You can share messages and files here.</p>
          </div>}
        </main>
      </section>
    </div>
  );
}
