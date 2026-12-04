import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { BellRing, CalendarDays, Clock, Video, Phone, MapPin, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { hasPermission } from '../lib/accessPermissions';

const CHECK_INTERVAL_MS = 60 * 1000;
const REMINDER_STORAGE_KEY = 'pangaea-appointment-reminders';

const meetingDate = (appointment) => new Date(`${appointment.appointmentDate}T${appointment.appointmentTime || '00:00'}:00`);

const reminderSlot = (minutesLeft) => {
  if (minutesLeft <= 0 || minutesLeft > 4 * 60) return null;
  // 4h to 1h: one reminder per hour; final hour: one per 10-minute window.
  if (minutesLeft <= 60) return `ten-minute-${Math.ceil(minutesLeft / 10)}`;
  return `hour-${Math.ceil(minutesLeft / 60)}`;
};

const channelIcon = (type) => {
  if (type === 'VIDEO_CALL') return <Video className="h-4 w-4" />;
  if (type === 'PHONE') return <Phone className="h-4 w-4" />;
  return <MapPin className="h-4 w-4" />;
};

export default function AppointmentReminder() {
  const { user } = useAuth();
  const [reminders, setReminders] = useState([]);
  const navigate = useNavigate();
  const canCheckAppointments = hasPermission(user, 'appointments', 'list') || hasPermission(user, 'appointments', 'reminder');

  useEffect(() => {
    if (!user?._id || !canCheckAppointments) return undefined;
    let active = true;
    const checkAppointments = async () => {
      try {
        const response = await axios.get('/api/appointments/me');
        if (!active) return;
        const now = new Date();
        const delivered = JSON.parse(sessionStorage.getItem(REMINDER_STORAGE_KEY) || '{}');
        const due = [];

        for (const appointment of response.data || []) {
          if (appointment.status !== 'SCHEDULED') continue;
          const startsAt = meetingDate(appointment);
          const minutesLeft = Math.ceil((startsAt.getTime() - now.getTime()) / 60000);
          const slot = reminderSlot(minutesLeft);
          const deliveryKey = `${appointment._id}:${slot}`;
          if (slot && !delivered[deliveryKey]) {
            delivered[deliveryKey] = now.toISOString();
            due.push({ ...appointment, minutesLeft });
          }
        }
        sessionStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(delivered));
        if (due.length) setReminders(current => [...current, ...due.filter(item => !current.some(existing => existing._id === item._id))]);
      } catch (error) {
        // Reminder retries on the next interval; no user-facing error is needed here.
        console.error('Appointment reminder check failed:', error);
      }
    };

    checkAppointments();
    const intervalId = window.setInterval(checkAppointments, CHECK_INTERVAL_MS);
    return () => { active = false; window.clearInterval(intervalId); };
  }, [canCheckAppointments, user?._id]);

  const appointment = reminders[0];
  if (!appointment) return null;
  const startsAt = meetingDate(appointment);
  const timeLeft = appointment.minutesLeft <= 60
    ? `${appointment.minutesLeft} minute${appointment.minutesLeft === 1 ? '' : 's'} remaining`
    : `${Math.ceil(appointment.minutesLeft / 60)} hours remaining`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
      <section className="w-full max-w-md overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-sky-700 to-indigo-700 px-5 py-4 text-white">
          <div className="flex items-center gap-2 font-extrabold"><BellRing className="h-5 w-5" /> Meeting reminder</div>
          <button onClick={() => setReminders(current => current.slice(1))} className="rounded-lg p-1 text-sky-100 hover:bg-white/15 hover:text-white" aria-label="Dismiss reminder"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4 p-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-sky-700">{timeLeft}</p>
            <h2 className="mt-1 text-xl font-black text-slate-900">{appointment.title}</h2>
            {appointment.leadName && <p className="mt-1 text-sm font-medium text-slate-600">Client: {appointment.leadName}</p>}
          </div>
          <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-sky-600" /> {startsAt.toLocaleDateString(undefined, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</div>
            <div className="flex items-center gap-2"><Clock className="h-4 w-4 text-sky-600" /> {startsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {appointment.durationMins || 30} minutes</div>
            <div className="flex items-center gap-2 text-slate-600">{channelIcon(appointment.type)} {appointment.type === 'VIDEO_CALL' ? 'Video Call' : appointment.type === 'PHONE' ? 'Phone Call' : 'In-Person'}</div>
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setReminders(current => current.slice(1))} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">Dismiss</button>
            <button onClick={() => { setReminders(current => current.slice(1)); navigate('/appointments'); }} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800">View meeting</button>
          </div>
        </div>
      </section>
    </div>
  );
}
