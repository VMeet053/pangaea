import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { UploadCloud, CheckCircle, AlertTriangle, FileText, ShieldCheck, Clock, Search, ArrowLeft, ChevronDown, Hash, User, Briefcase } from 'lucide-react';

const SEARCH_TYPES = [
  {
    value: 'caseNo',
    label: 'Case Reference No',
    icon: Briefcase,
    placeholder: 'e.g. CASE-2026...',
    hint: 'Your application tracking ID'
  },
  {
    value: 'leadNo',
    label: 'Lead Number',
    icon: Hash,
    placeholder: 'e.g. LEAD-0001 or 1',
    hint: 'Lead registration number'
  },
  {
    value: 'name',
    label: 'Client Name',
    icon: User,
    placeholder: 'e.g. John Smith',
    hint: 'First and / or last name'
  }
];

const ClientPortal = () => {
  const [caseDetails, setCaseDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(null);
  const [searchId, setSearchId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [searchType, setSearchType] = useState('caseNo');
  const [matches, setMatches] = useState([]);

  const activeSearchType = SEARCH_TYPES.find(s => s.value === searchType) || SEARCH_TYPES[0];
  const IconComp = activeSearchType.icon;

  const handleSearch = async (e) => {
    e?.preventDefault?.();
    const q = searchId.trim();
    if (!q) return;

    setLoading(true);
    setErrorMsg('');
    setMatches([]);
    try {
      const res = await axios.post('/api/immigration/search', {
        type: searchType,
        query: q
      });
      const data = res.data;
      if (!data || !data.matches || data.matches.length === 0) {
        setErrorMsg(data?.message || `No application found. Please check your ${activeSearchType.label.toLowerCase()} and try again.`);
        setCaseDetails(null);
        return;
      }
      if (data.matches.length === 1) {
        setCaseDetails(data.matches[0]);
        setMatches([]);
      } else {
        setMatches(data.matches);
        setCaseDetails(null);
      }
    } catch (error) {
      console.error('Failed to fetch case details', error);
      const msg = error.response?.data?.detail || "An error occurred while searching. Please try again later.";
      setErrorMsg(msg);
      setCaseDetails(null);
    } finally {
      setLoading(false);
    }
  };

  const selectMatch = (match) => {
    setCaseDetails(match);
    setMatches([]);
  };

  const handleFileUpload = async (documentName, file) => {
    if (!file) return;
    setUploadingDoc(documentName);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await axios.post(`/api/immigration/public/cases/${caseDetails._id}/documents/${documentName}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (response.status === 200) {
        setCaseDetails(prev => ({
          ...prev,
          documents: prev.documents.map(doc =>
            doc.documentName === documentName
              ? { ...doc, status: 'Pending Review', fileUrl: response.data.url }
              : doc
          )
        }));
      }
    } catch (error) {
      console.error("Upload failed", error);
      alert('Upload failed. Please try again.');
    } finally {
      setUploadingDoc(null);
    }
  };

  return (
    <div>
      <div className="max-w-5xl mx-auto">

        {!caseDetails && (
          <div className="bg-white rounded-3xl shadow-xl overflow-hidden mb-8 border border-slate-100/60 relative p-10 sm:p-16 text-center max-w-2xl mx-auto mt-10">
            <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-bl from-indigo-100 to-transparent rounded-bl-full opacity-50 pointer-events-none"></div>

            <ShieldCheck className="w-20 h-20 text-indigo-500 mx-auto mb-6" />
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-800 tracking-tight mb-4">Track Your Application</h1>
            <p className="text-slate-500 text-lg mb-8">Securely access your document checklist and upload files.</p>

            <form onSubmit={handleSearch} className="relative max-w-lg mx-auto space-y-4">
              <div className="grid grid-cols-3 gap-2 mb-2">
                {SEARCH_TYPES.map(t => {
                  const Ic = t.icon;
                  const active = searchType === t.value;
                  return (
                    <button
                      type="button"
                      key={t.value}
                      onClick={() => { setSearchType(t.value); setErrorMsg(''); setMatches([]); }}
                      className={`flex flex-col items-center justify-center gap-1.5 px-2 py-3 rounded-2xl border-2 transition-all duration-200 ${
                        active
                          ? 'border-indigo-500 bg-indigo-50 shadow-md shadow-indigo-100 text-indigo-700'
                          : 'border-slate-200 bg-white hover:border-indigo-200 hover:bg-indigo-50/40 text-slate-600'
                      }`}
                    >
                      <Ic className={`w-5 h-5 ${active ? 'text-indigo-600' : 'text-slate-400'}`} />
                      <span className={`text-[11px] sm:text-xs font-bold leading-tight ${active ? 'text-indigo-700' : 'text-slate-500'}`}>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <IconComp className="absolute left-4 top-4 w-6 h-6 text-slate-400" />
                <input
                  type="text"
                  value={searchId}
                  onChange={(e) => setSearchId(e.target.value)}
                  placeholder={activeSearchType.placeholder}
                  className="w-full pl-14 pr-32 py-4 rounded-2xl border-2 border-indigo-100 bg-white focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all text-lg text-slate-800 shadow-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="absolute right-2 top-2 bottom-2 px-6 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-colors flex items-center shadow-md shadow-indigo-200"
                >
                  {loading ? (
                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                  ) : 'Track'}
                </button>
              </div>
              <p className="text-xs text-slate-400 font-medium">{activeSearchType.hint}</p>

              {errorMsg && (
                <p className="text-rose-500 text-sm font-bold mt-2 bg-rose-50 py-2.5 rounded-xl border border-rose-100">{errorMsg}</p>
              )}
            </form>

            {matches.length > 0 && (
              <div className="mt-10 max-w-lg mx-auto text-left">
                <div className="flex items-center gap-2 mb-4">
                  <Search className="w-4 h-4 text-slate-400" />
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                    {matches.length} application{matches.length > 1 ? 's' : ''} found — select yours
                  </h3>
                </div>
                <div className="space-y-3">
                  {matches.map((m, i) => (
                    <button
                      key={i}
                      onClick={() => selectMatch(m)}
                      className="w-full text-left bg-white hover:bg-indigo-50 border-2 border-slate-200 hover:border-indigo-300 rounded-2xl p-4 sm:p-5 transition-all group shadow-sm hover:shadow-lg"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <User className="w-4 h-4 text-indigo-500" />
                            <p className="font-extrabold text-slate-800 text-base sm:text-lg">{m.clientName || 'Unknown Client'}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {m.trackingId && (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold font-mono">
                                <Briefcase className="w-3 h-3 mr-1" />{m.trackingId}
                              </span>
                            )}
                            {m.leadCode && (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-bold font-mono">
                                <Hash className="w-3 h-3 mr-1" />{m.leadCode}
                              </span>
                            )}
                            {m.pipelineStage && (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                                {m.pipelineStage}
                              </span>
                            )}
                          </div>
                        </div>
                        <ChevronDown className="w-6 h-6 text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-1 transition-all -rotate-90 flex-shrink-0" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {caseDetails && (
          <>
            <button
              onClick={() => { setCaseDetails(null); setSearchId(''); setMatches([]); }}
              className="mb-6 flex items-center text-sm font-bold text-slate-500 hover:text-indigo-600 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Search
            </button>

            <div className="bg-white rounded-3xl shadow-xl overflow-hidden mb-8 border border-slate-100/60 relative">
              <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-bl from-indigo-100 to-transparent rounded-bl-full opacity-50 pointer-events-none"></div>
              <div className="p-8 sm:p-10 relative z-10">
                <div className="flex items-center gap-3 mb-2">
                  <ShieldCheck className="text-indigo-600 w-8 h-8" />
                  <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-800 tracking-tight">Client Portal</h1>
                </div>
                <p className="text-slate-500 text-lg font-medium">Secure Document Upload Center</p>

                <div className="mt-8 flex items-center gap-3 bg-gradient-to-r from-indigo-50 to-slate-50 rounded-2xl p-4 border border-indigo-100">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-extrabold text-xl shadow-md">
                    {(caseDetails.clientName || '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    {caseDetails.clientId ? (
                      <Link
                        to={`/leads/${caseDetails.clientId}`}
                        className="block w-fit max-w-full font-extrabold text-slate-800 text-lg truncate rounded hover:text-indigo-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        title={`Open ${caseDetails.clientName}'s lead`}
                      >
                        {caseDetails.clientName}
                      </Link>
                    ) : (
                      <p className="font-extrabold text-slate-800 text-lg truncate">{caseDetails.clientName}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      {caseDetails.leadCode && (
                        <span className="inline-flex items-center text-xs font-bold text-indigo-600 font-mono">
                          <Hash className="w-3 h-3 mr-1" />{caseDetails.leadCode}
                        </span>
                      )}
                      {caseDetails.visaType && (
                        <span className="inline-flex items-center text-xs font-bold text-slate-500">
                          • {caseDetails.visaType} Visa
                        </span>
                      )}
                      {caseDetails.targetCountry && (
                        <span className="inline-flex items-center text-xs font-bold text-slate-500">
                          → {caseDetails.targetCountry}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100 shadow-inner">
                      <p className="text-xs uppercase font-bold text-slate-400 tracking-wider mb-1">Application Reference</p>
                      <p className="text-lg font-bold text-slate-800 font-mono">{caseDetails.trackingId || 'Not created yet'}</p>
                  </div>
                  <div className="bg-indigo-50 rounded-2xl p-5 border border-indigo-100 shadow-inner">
                      <p className="text-xs uppercase font-bold text-indigo-400 tracking-wider mb-1">Current Stage</p>
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse"></div>
                        <p className="text-lg font-bold text-indigo-900">{caseDetails.pipelineStage}</p>
                      </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mb-6 flex items-center justify-between px-2">
              <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Required Documents</h2>
              <span className="text-sm font-medium text-slate-500 bg-white px-4 py-1.5 rounded-full shadow-sm border border-slate-200">
                {caseDetails.documents?.filter(d => d.status === 'Approved').length || 0} of {caseDetails.documents?.length || 0} Approved
              </span>
            </div>

            <div className="space-y-5">
              {caseDetails.recordType === "lead" && <p className="p-5 rounded-xl bg-sky-50 text-sky-900">Lead found. The application reference and document checklist will appear once an application is created.</p>}
              {caseDetails.documents?.map((doc, index) => {
                const isApproved = doc.status === 'Approved';
                const isRejected = doc.status === 'Rejected';
                const isPendingUpload = doc.status === 'Pending Upload';

                return (
                <div key={index} className={`group bg-white rounded-3xl p-6 sm:p-8 border shadow-sm hover:shadow-xl transition-all duration-300 ease-out flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 relative overflow-hidden ${
                  isApproved ? 'border-emerald-200 bg-emerald-50/20' :
                  isRejected ? 'border-rose-200 bg-rose-50/20' :
                  'border-slate-200'
                }`}>

                  <div className={`absolute top-0 left-0 w-2 h-full transition-all duration-500 ${
                    isApproved ? 'bg-emerald-400' : isRejected ? 'bg-rose-400' : 'bg-amber-400'
                  }`}></div>

                  <div className="pl-3 flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-bold text-slate-800">{doc.documentName}</h3>
                      {doc.isMandatory ? (
                        <span className="px-3 py-1 text-[10px] uppercase font-extrabold tracking-widest text-rose-700 bg-rose-100 rounded-full">Required</span>
                      ) : (
                        <span className="px-3 py-1 text-[10px] uppercase font-extrabold tracking-widest text-slate-500 bg-slate-100 rounded-full border border-slate-200">Optional</span>
                      )}
                    </div>

                    <div className="flex items-center mt-3">
                      <div className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                        isApproved ? 'text-emerald-700 bg-emerald-100' :
                        isRejected ? 'text-rose-700 bg-rose-100' :
                        isPendingUpload ? 'text-amber-700 bg-amber-100' : 'text-blue-700 bg-blue-100'
                      }`}>
                        {isApproved && <CheckCircle className="w-3.5 h-3.5 mr-1.5" />}
                        {isRejected && <AlertTriangle className="w-3.5 h-3.5 mr-1.5" />}
                        {(!isApproved && !isRejected) && <Clock className="w-3.5 h-3.5 mr-1.5" />}
                        {doc.status}
                      </div>
                    </div>

                    {isRejected && doc.rejectionReason && (
                      <div className="mt-4 p-4 bg-rose-50 border border-rose-100 text-rose-800 text-sm rounded-2xl flex items-start gap-3 shadow-inner">
                        <AlertTriangle className="w-5 h-5 text-rose-500 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="font-bold mb-0.5 text-rose-900">Agent Feedback</p>
                          <p className="text-rose-700 leading-relaxed">{doc.rejectionReason}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex-shrink-0 w-full sm:w-auto">
                    {(isPendingUpload || isRejected) ? (
                      <label className={`relative cursor-pointer w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl shadow-sm text-sm font-bold transition-all duration-300 transform active:scale-95 ${
                        uploadingDoc === doc.documentName
                          ? 'bg-indigo-300 text-white cursor-not-allowed'
                          : 'bg-indigo-600 hover:bg-indigo-700 hover:shadow-indigo-200/50 hover:shadow-lg text-white'
                      }`}>
                        {uploadingDoc === doc.documentName ? (
                          <span className="flex items-center">
                            <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                            Uploading...
                          </span>
                        ) : (
                          <>
                            <UploadCloud className="w-5 h-5" />
                            Select File
                          </>
                        )}
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => handleFileUpload(doc.documentName, e.target.files[0])}
                          disabled={uploadingDoc === doc.documentName}
                        />
                      </label>
                    ) : (
                      <a href={doc.fileUrl || "#"} target="_blank" rel="noopener noreferrer" className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3.5 border-2 border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 rounded-2xl shadow-sm text-sm font-bold text-slate-700 transition-all duration-300">
                        <FileText className="w-5 h-5 text-slate-400" />
                        View Document
                      </a>
                    )}
                  </div>
                </div>
              )})}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ClientPortal;
