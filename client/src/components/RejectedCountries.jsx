import React, { useState, useRef, useEffect } from "react";
import { countries } from "../lib/countries";
import { ChevronDown, X, Search } from "lucide-react";

export default function RejectedCountries({ value = [], onChange, error }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef(null);

  const selected = Array.isArray(value) ? value : [];
  const filtered = countries.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    function handleOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const toggle = (name) => {
    if (selected.includes(name)) {
      onChange(selected.filter(n => n !== name));
    } else {
      onChange([...selected, name]);
    }
  };

  const remove = (name, e) => {
    e.stopPropagation();
    onChange(selected.filter(n => n !== name));
  };

  return (
    <div className="mt-4">
      <label className="block text-sm font-medium text-sky-900 mb-2">
        *Countries that rejected your visa
      </label>

      <div className="relative" ref={ref}>

        {/* Trigger */}
        <div
          onClick={() => setOpen(o => !o)}
          className={`min-h-[42px] w-full flex flex-wrap items-center gap-1.5 px-3 py-2 cursor-pointer border rounded-lg bg-white transition-colors ${open ? "border-sky-500 ring-2 ring-sky-100" : "border-slate-300 hover:border-slate-400"} ${error ? "border-red-400" : ""}`}
        >
          {selected.length === 0 && (
            <span className="text-sm text-slate-400 select-none">Select countries...</span>
          )}
          {selected.map(name => (
            <span key={name} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-medium">
              {name}
              <button type="button" onClick={(e) => remove(name, e)} className="hover:text-sky-900 flex items-center">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          <ChevronDown className={`w-4 h-4 text-slate-400 ml-auto flex-shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </div>

        {/* Dropdown — positioned directly below trigger */}
        {open && (
          <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">

            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-100">
              <Search className="w-4 h-4 text-slate-400 flex-shrink-0" />
              <input
                autoFocus
                type="text"
                placeholder="Search countries..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                onClick={e => e.stopPropagation()}
                className="flex-1 text-sm outline-none placeholder-slate-400 bg-transparent"
              />
              {search && (
                <button type="button" onClick={() => setSearch("")} className="flex items-center">
                  <X className="w-3.5 h-3.5 text-slate-400 hover:text-slate-600" />
                </button>
              )}
            </div>

            {selected.length > 0 && (
              <div className="px-3 py-1.5 text-xs text-sky-700 bg-sky-50 border-b border-sky-100 flex items-center justify-between">
                <span>{selected.length} {selected.length === 1 ? "country" : "countries"} selected</span>
                <button type="button" className="underline hover:text-sky-900" onClick={(e) => { e.stopPropagation(); onChange([]); }}>
                  Clear all
                </button>
              </div>
            )}

            <div className="max-h-52 overflow-y-auto">
              {filtered.length === 0 && (
                <p className="px-4 py-6 text-sm text-center text-slate-400">No countries found.</p>
              )}
              {filtered.map(c => {
                const isSelected = selected.includes(c.name);
                return (
                  <div
                    key={c.code}
                    onClick={(e) => { e.stopPropagation(); toggle(c.name); }}
                    className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer text-sm transition-colors select-none ${isSelected ? "bg-sky-50 text-sky-800 font-medium" : "text-slate-700 hover:bg-slate-50"}`}
                  >
                    <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${isSelected ? "bg-sky-600 border-sky-600" : "border-slate-300 bg-white"}`}>
                      {isSelected && (
                        <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </span>
                    {c.name}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {error && <p role="alert" className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  );
}
