import axios from 'axios';
import { useEffect, useState } from 'react';

let filterPromise;
export function useStudyQaFilters() {
  const [filters, setFilters] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    if (!filterPromise) filterPromise = axios.get('/api/studyqa/filters').then(r => r.data.data).catch(e => { filterPromise = null; throw e; });
    setError('');
    filterPromise.then(data => { if (active) setFilters(data); }).catch(e => { if (active) setError(studyError(e)); });
    return () => { active = false; };
  }, [attempt]);
  return { filters, error, retry: () => setAttempt(n => n + 1) };
}
export const studyError = e => typeof e.response?.data?.detail === 'string' ? e.response.data.detail : 'StudyQA could not be reached. Please try again.';
export const option = (value, label = value) => ({ value, label });
export const options = items => (items || []).map(item => typeof item === 'string' ? option(item) : option(item.slug || item.code, item.name || item.label || item.slug));
export const currencies = ['AUD', 'CAD', 'GBP', 'USD', 'EUR', 'INR', 'NZD', 'SGD', 'AED', 'CHF', 'JPY', 'CNY', 'HKD', 'ZAR', 'MYR', 'PHP', 'NPR', 'BDT', 'PKR', 'KRW', 'SEK', 'NOK', 'DKK', 'PLN', 'TRY', 'IDR', 'THB', 'VND', 'BRL', 'MXN'];
export function searchCatalogue(kind, params) { return axios.get('/api/studyqa/catalogue/' + kind, { params }).then(r => r.data); }
export function getDetail(kind, id) { return axios.get('/api/studyqa/detail/' + kind + '/' + encodeURIComponent(id)).then(r => r.data.data); }
