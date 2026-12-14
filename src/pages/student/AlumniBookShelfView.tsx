import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { BookOpen, GraduationCap, Search, ShieldCheck, Sparkles, User } from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import AccountSecurityCard from '../../components/auth/AccountSecurityCard';

const FlipbookReaderModal = React.lazy(
  () => import('../../components/lms-book/FlipbookReaderModal')
);

interface AlumniBookItem {
  id: string;
  title: string;
  description: string;
  subject: string;
  className: string;
  teacherName: string;
  pageCount: number;
  grantType: string;
  grantedAt: number;
  myProgressPercent: number;
}

export const AlumniBookShelfView: React.FC<{ profile: any }> = ({ profile }) => {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || '';

  const [activeTab, setActiveTab] = useState<'books' | 'profile'>('books');
  const [books, setBooks] = useState<AlumniBookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [openBookId, setOpenBookId] = useState<string | null>(null);

  const loadAlumniBooks = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/lms/books/alumni?tenantId=${encodeURIComponent(tenantId)}`, {
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setBooks(Array.isArray(json.books) ? json.books : []);
      } else {
        setBooks([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlumniBooks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const subjects = useMemo(() => {
    const s = new Set<string>();
    books.forEach((b) => b.subject && s.add(b.subject));
    return Array.from(s).sort();
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      const matchSubj = subjectFilter === 'ALL' || b.subject === subjectFilter;
      const matchQ =
        !q ||
        b.title.toLowerCase().includes(q) ||
        b.subject.toLowerCase().includes(q) ||
        b.teacherName.toLowerCase().includes(q);
      return matchSubj && matchQ;
    });
  }, [books, search, subjectFilter]);

  return (
    <div className="space-y-6">
      {/* ALUMNI HEADER BANNER */}
      <div className="bg-white rounded-2xl shadow-sm border border-violet-100 overflow-hidden">
        <div className="p-6 sm:p-8 bg-gradient-to-br from-violet-700 via-indigo-700 to-slate-900 text-white">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-bold">
                <GraduationCap className="w-4 h-4" />
                Portal Alumni • Akses Khusus Buku Berlisensi
              </div>
              <h2 className="text-2xl font-bold">Halo, {profile?.name || 'Alumni'}!</h2>
              <p className="text-indigo-100 text-sm max-w-xl">
                Selamat datang kembali di rak buku digital pribadi Anda. Anda dapat terus mempelajari buku interaktif &amp; simulasi yang berlisensi pada akun Google Anda.
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-sm px-5 py-3.5 rounded-xl border border-white/20 text-center shrink-0">
              <p className="text-[11px] uppercase tracking-wider text-indigo-200 font-semibold">Koleksi Buku</p>
              <p className="text-3xl font-extrabold">{books.length}</p>
            </div>
          </div>
        </div>

        <div className="flex border-t border-gray-100">
          <button
            type="button"
            onClick={() => setActiveTab('books')}
            className={`flex-1 py-4 px-4 text-sm font-bold flex items-center justify-center gap-2 transition ${
              activeTab === 'books'
                ? 'text-violet-700 border-b-2 border-violet-600 bg-violet-50/50'
                : 'text-gray-500 hover:bg-gray-50'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Rak Buku Saya ({books.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex-1 py-4 px-4 text-sm font-bold flex items-center justify-center gap-2 transition ${
              activeTab === 'profile'
                ? 'text-violet-700 border-b-2 border-violet-600 bg-violet-50/50'
                : 'text-gray-500 hover:bg-gray-50'
            }`}
          >
            <User className="w-4 h-4" />
            Profil &amp; Keamanan
          </button>
        </div>
      </div>

      {activeTab === 'books' ? (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari judul buku, mata pelajaran, atau nama guru..."
                className="w-full pl-10 pr-4 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
            {subjects.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubjectFilter('ALL')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    subjectFilter === 'ALL'
                      ? 'bg-violet-600 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  Semua Mapel
                </button>
                {subjects.map((subj) => (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSubjectFilter(subj)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      subjectFilter === subj
                        ? 'bg-violet-600 text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {subj}
                  </button>
                ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="py-12 flex justify-center">
              <div className="animate-spin h-8 w-8 border-4 border-violet-600 rounded-full border-t-transparent" />
            </div>
          ) : filteredBooks.length === 0 ? (
            <div className="p-10 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-2">
              <Sparkles className="w-10 h-10 text-violet-300 mx-auto" />
              <h3 className="font-bold text-slate-800 text-base">
                {books.length === 0 ? 'Belum Ada Buku Berlisensi di Rak Anda' : 'Tidak Ada Buku yang Cocok'}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                {books.length === 0
                  ? 'Hanya buku interaktif yang pernah diberikan lisensi permanen oleh guru Anda atau buku yang Anda miliki yang akan muncul di sini.'
                  : 'Coba ubah kata kunci pencarian atau pilih filter mata pelajaran lain.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredBooks.map((b) => (
                <div
                  key={b.id}
                  className="border border-violet-100 bg-gradient-to-br from-white to-violet-50/40 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-violet-300 hover:shadow-md transition"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800">
                        {b.subject}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {b.grantType === 'purchased' ? 'Dimiliki (Berbayar)' : 'Lisensi Guru'}
                      </span>
                    </div>
                    <h4 className="font-bold text-slate-900 text-base leading-snug">{b.title}</h4>
                    <p className="text-xs text-slate-500">
                      Oleh {b.teacherName} • {b.pageCount} halaman
                    </p>
                    {b.description && (
                      <p className="text-xs text-slate-600 line-clamp-2">{b.description}</p>
                    )}
                    <div className="pt-1">
                      <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                        <span>Progres Baca</span>
                        <span className="font-bold text-violet-700">{b.myProgressPercent}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-violet-600 rounded-full transition-all"
                          style={{ width: `${Math.min(100, b.myProgressPercent || 0)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenBookId(b.id)}
                    className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" /> Buka Flipbook Interaktif
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-violet-600 shrink-0" />
            <span>
              Semua buku digital dilindungi lisensi pribadi atas nama <strong>{profile?.name}</strong> ({profile?.email}).
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Identitas Alumni</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-gray-500">Nama Lengkap</p>
                <p className="font-semibold text-gray-900">{profile?.name || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Email Google Terdaftar</p>
                <p className="font-semibold text-gray-900">{profile?.email || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">NIS / NISN</p>
                <p className="font-semibold text-gray-900">{profile?.nisn || profile?.nis || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Status</p>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-violet-100 text-violet-800">
                  Lulus (Alumni)
                </span>
              </div>
            </div>
          </div>

          <AccountSecurityCard />
        </div>
      )}

      <Suspense
        fallback={
          openBookId ? (
            <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center text-white text-sm">
              Membuka Flipbook Interaktif...
            </div>
          ) : null
        }
      >
        {openBookId && (
          <FlipbookReaderModal
            bookId={openBookId}
            tenantId={tenantId}
            viewAs="student"
            onClose={() => {
              setOpenBookId(null);
              loadAlumniBooks();
            }}
            onProgressUpdated={() => loadAlumniBooks()}
          />
        )}
      </Suspense>
    </div>
  );
};

export default AlumniBookShelfView;
