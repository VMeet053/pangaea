import { useEffect, useState } from 'react';

export function useClientPagination(items, pageSize = 10, resetKey = '') {
  const [page, setPage] = useState(1);
  const totalItems = Array.isArray(items) ? items.length : 0;
  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize));

  useEffect(() => { setPage(1); }, [resetKey]);
  useEffect(() => { setPage(current => Math.min(current, pageCount)); }, [pageCount]);

  const firstItem = totalItems ? (page - 1) * pageSize + 1 : 0;
  const lastItem = Math.min(page * pageSize, totalItems);
  const pageItems = (Array.isArray(items) ? items : []).slice(firstItem - 1, lastItem);

  return { page, setPage, pageCount, totalItems, firstItem, lastItem, pageItems };
}

export function PaginationControls({ page, pageCount, totalItems, firstItem, lastItem, onPageChange, loading = false }) {
  if (!totalItems) return null;

  const start = Math.max(1, Math.min(page - 2, pageCount - 4));
  const pages = Array.from({ length: Math.min(5, pageCount) }, (_, index) => start + index);
  const buttonClass = 'inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
      <span aria-live="polite">Showing {firstItem}–{lastItem} of {totalItems}</span>
      <nav aria-label="List pagination" className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={`${buttonClass} border-slate-300 bg-white hover:bg-slate-50`} disabled={loading || page <= 1} onClick={() => onPageChange(Math.max(1, page - 1))}>Previous</button>
        {pages.map(pageNumber => <button key={pageNumber} type="button" aria-label={`Page ${pageNumber}`} aria-current={page === pageNumber ? 'page' : undefined} className={`${buttonClass} ${page === pageNumber ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-300 bg-white hover:bg-slate-50'}`} disabled={loading} onClick={() => onPageChange(pageNumber)}>{pageNumber}</button>)}
        <button type="button" className={`${buttonClass} border-slate-300 bg-white hover:bg-slate-50`} disabled={loading || page >= pageCount} onClick={() => onPageChange(Math.min(pageCount, page + 1))}>Next</button>
      </nav>
    </div>
  );
}
