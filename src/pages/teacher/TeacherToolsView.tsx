import React, { useState, useEffect } from 'react';
import { ExternalLink, Key, Printer } from 'lucide-react';
import { getTeacherToolsResult } from '../../domains/teacher/services';
import { useTenant } from '../../foundation/tenant/TenantContext';
import TeacherLjkStudioPanel from '../../components/academic/TeacherLjkStudioPanel';

export default function TeacherToolsView() {
  const { activeTenant } = useTenant();
  const [subTab, setSubTab] = useState<'ljk' | 'external_tools'>('ljk');
  const [tools, setTools] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTools();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenant?.id]);

  const fetchTools = async () => {
    try {
      const res = await getTeacherToolsResult();
      if (res.isSuccess) {
        const list = res.getValue() || [];
        setTools(list.filter((t: any) => !activeTenant?.id || !t.tenantId || t.tenantId === activeTenant.id));
      }
    } catch (e) {
      console.error('Error fetching tools:', e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation inside Alat Guru */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('ljk')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
            subTab === 'ljk'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <Printer className="w-4 h-4" />
          <span>Studio Cetak LJK</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('external_tools')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
            subTab === 'external_tools'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <Key className="w-4 h-4" />
          <span>Alat Bantu Mengajar ({tools.length})</span>
        </button>
      </div>

      {subTab === 'ljk' && <TeacherLjkStudioPanel />}

      {subTab === 'external_tools' && (
        <div className="space-y-6">
          <div className="mb-4">
            <h3 className="text-lg font-bold text-gray-900 flex items-center">
              <Key className="w-5 h-5 mr-2 text-blue-600" /> Alat Bantu Mengajar
            </h3>
            <p className="text-sm text-gray-500 mt-1">
              Akses cepat ke berbagai alat bantu berbasis AI dan utilitas eksternal lainnya.
            </p>
          </div>

          {loading ? (
            <div className="p-8 text-center text-gray-500">Memuat alat bantu...</div>
          ) : tools.length === 0 ? (
            <div className="p-8 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200">
              <Key className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">Belum ada alat bantu eksternal yang ditambahkan sekolah saat ini.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {tools.map((tool) => (
                <a
                  key={tool.id}
                  href={tool.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group block bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md hover:border-blue-300 transition-all cursor-pointer"
                >
                  <div className="flex justify-between items-start mb-3">
                    <h4 className="font-bold text-gray-900 group-hover:text-blue-700 transition-colors">
                      {tool.title}
                    </h4>
                    <ExternalLink className="w-4 h-4 text-gray-400 group-hover:text-blue-500" />
                  </div>
                  <p className="text-sm text-gray-600 line-clamp-3">{tool.description}</p>
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
