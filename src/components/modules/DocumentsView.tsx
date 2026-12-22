import React, { useMemo, useState } from 'react';
import { Upload, Search, Eye, Download, Trash2, FolderOpen, Archive } from 'lucide-react';
import { HospitalDocument, Patient } from '../../lib/types';
import { exportDocumentsZip, getFileBlob } from '../../lib/docVault';
import {
  Modal,
  SectionHeader,
  EmptyState,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  btnGhostCls,
} from '../ui/Primitives';
import { PatientSearchPicker } from '../ui/PatientSearchPicker';

interface Props {
  documents: HospitalDocument[];
  patients: Patient[];
  onUpload: (patient: Patient, files: FileList, category: string, description: string, tags: string[]) => Promise<void>;
  onDelete: (doc: HospitalDocument) => Promise<void>;
  onOpenPatient: (id: string) => void;
  onNotify?: (message: string) => void;
  canCreate: boolean;
  canDelete: boolean;
}

const CATEGORIES = [
  'Previous Medical Reports',
  'Scanned Prescriptions',
  'X-ray / MRI / CT Scans',
  'Blood Test Reports',
  'Insurance Documents',
  'Discharge Summaries',
  'Referral Letters',
];

export function DocumentsView({ documents, patients, onUpload, onDelete, onOpenPatient, onNotify, canCreate, canDelete }: Props) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [patientId, setPatientId] = useState(patients[0]?.id || '');
  const [desc, setDesc] = useState('');
  const [tags, setTags] = useState('');
  const [dragging, setDragging] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [preview, setPreview] = useState<{ name: string; url: string; type: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return documents;
    const digits = q.replace(/\D/g, '');
    return documents.filter((d) => {
      const pat = patients.find((p) => p.id === d.patientId);
      if (
        d.fileName.toLowerCase().includes(q) ||
        d.patientName.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        (pat?.patientCode || '').toLowerCase().includes(q) ||
        (pat?.uhid || '').toLowerCase().includes(q) ||
        (pat?.phone || '').toLowerCase().includes(q)
      ) {
        return true;
      }
      if (digits.length >= 2 && [pat?.phone, pat?.altPhone, pat?.whatsapp].some((ph) => (ph || '').replace(/\D/g, '').includes(digits))) {
        return true;
      }
      return false;
    });
  }, [documents, search, patients]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const pat = patients.find((p) => p.id === (patientId || patients[0]?.id));
    if (!pat) return;
    await onUpload(
      pat,
      files,
      category,
      desc,
      tags.split(',').map((t) => t.trim()).filter(Boolean)
    );
    setDesc('');
    setTags('');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Documents & File Management"
        subtitle={`${documents.length} medical documents · Drag-and-drop multi-upload with preview, download, and ZIP backup`}
        actions={
          documents.length > 0 ? (
            <button
              disabled={zipping}
              onClick={async () => {
                setZipping(true);
                try {
                  const count = await exportDocumentsZip(documents);
                  onNotify?.(`Exported ZIP backup with ${count} local file(s) and CSV manifest.`);
                } finally {
                  setZipping(false);
                }
              }}
              className={btnSecondaryCls}
            >
              <Archive className="w-4 h-4" />
              {zipping ? 'Building ZIP...' : 'Download Backup ZIP'}
            </button>
          ) : undefined
        }
      />

      {canCreate && patients.length > 0 && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`bg-white border-2 border-dashed rounded-xl p-6 transition-colors ${
            dragging ? 'border-[#0F766E] bg-[#0F766E]/[0.03]' : 'border-[#CBD5E1]'
          }`}
        >
          <div className="grid sm:grid-cols-4 gap-3 mb-4">
            <PatientSearchPicker
              patients={patients}
              value={patientId || patients[0]?.id || ''}
              onChange={setPatientId}
              variant="compact"
              placeholder="Search patient name, phone, ID..."
            />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Tags (comma-separated)" className={inputCls} />
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Brief description" className={inputCls} />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#64748B]">Drag and drop PDFs, X-ray images (JPG/PNG), or Word documents here — or select files manually.</p>
            <label className={btnPrimaryCls}>
              <Upload className="w-4 h-4" /> Choose Files
              <input type="file" multiple className="hidden" onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} />
            </label>
          </div>
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by file name, patient, category, or tag..." className={`${inputCls} pl-9`} />
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={<FolderOpen className="w-5 h-5" />} title="No documents uploaded" description="Upload patient scans, reports, prescriptions, and insurance files above." />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="py-2.5 px-5 font-medium">File</th>
                  <th className="py-2.5 px-4 font-medium">Patient</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium">Size · Date</th>
                  <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((d) => (
                  <tr key={d.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                    <td className="py-3 px-5">
                      <div className="text-xs font-semibold text-[#0F172A]">{d.fileName}</div>
                      {d.description && <div className="text-[11px] text-[#64748B] truncate max-w-[240px]">{d.description}</div>}
                    </td>
                    <td className="py-3 px-4">
                      <button onClick={() => onOpenPatient(d.patientId)} className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer">
                        {d.patientName}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475569]">{d.category}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#64748B] tabular-nums">{d.fileSizeLabel || '-'} · {d.uploadedDate}</td>
                    <td className="py-3 px-5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={async () => {
                            const blob = await getFileBlob(d.storageRef || d.id);
                            setPreview({ name: d.fileName, url: blob ? URL.createObjectURL(blob) : '', type: d.fileType });
                          }}
                          className={btnGhostCls}
                        >
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                        <button
                          onClick={async () => {
                            const blob = await getFileBlob(d.storageRef || d.id);
                            if (!blob) return;
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = d.fileName;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          className={btnGhostCls}
                        >
                          <Download className="w-3.5 h-3.5" /> Download
                        </button>
                        {canDelete && (
                          <button onClick={() => onDelete(d)} className="p-1.5 text-[#DC2626] hover:bg-red-50 rounded cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={Boolean(preview)} onClose={() => { if (preview?.url) URL.revokeObjectURL(preview.url); setPreview(null); }} title={preview?.name || 'Document Preview'} maxWidth="max-w-3xl">
        {preview?.url ? (
          preview.type.startsWith('image/') ? (
            <img src={preview.url} alt={preview.name} className="max-h-[65vh] mx-auto rounded-lg" />
          ) : (
            <iframe src={preview.url} title={preview.name} className="w-full h-[65vh] border border-[#E2E8F0] rounded-lg" />
          )
        ) : (
          <p className="text-sm text-[#64748B] text-center py-8">Preview binary is stored on the uploading device. Metadata record is synced in Firestore.</p>
        )}
      </Modal>
    </div>
  );
}
