import { useEffect, useState } from 'react';
import { dismissUpload, retryUpload, subscribeUploads, type UploadJob } from '../lib/uploads';
import { connectGoogle } from './DriveSettings';

export function useUploads(): UploadJob[] {
  const [jobs, setJobs] = useState<UploadJob[]>([]);
  useEffect(() => subscribeUploads(setJobs), []);
  return jobs;
}

function pct(j: UploadJob): number {
  return j.size ? Math.round((j.sent / j.size) * 100) : 0;
}

export function UploadLine({ job, onGo }: { job: UploadJob; onGo?: (r: 'settings') => void }) {
  const where = job.target ? `${job.target}/` : '';
  switch (job.status) {
    case 'done':
      return (
        <div className="upl done">
          <span className="upl-label">Filed to Drive</span>
          <span className="upl-path">{where}{job.fileName}</span>
          {job.link && <a href={job.link} target="_blank" rel="noreferrer">Open</a>}
          <button className="x" aria-label="Dismiss" onClick={() => dismissUpload(job.id)}>×</button>
        </div>
      );
    case 'uploading':
    case 'queued':
      return (
        <div className="upl">
          <span className="upl-label">{job.status === 'queued' ? 'Waiting to upload' : `Uploading ${pct(job)}%`}</span>
          <span className="upl-path">{job.fileName ? where + job.fileName : `${(job.size / 1e6).toFixed(0)} MB`}</span>
          <div className="upl-bar"><div style={{ width: `${pct(job)}%` }} /></div>
        </div>
      );
    case 'needs-auth':
      return (
        <div className="upl warn">
          <span className="upl-label">Google sign-in expired</span>
          <button className="small-btn primary" onClick={() => connectGoogle('home')}>Reconnect &amp; upload</button>
        </div>
      );
    case 'needs-folder':
      return (
        <div className="upl warn">
          <span className="upl-label">No Drive folder chosen</span>
          <button className="small-btn" onClick={() => onGo?.('settings')}>Choose folder</button>
        </div>
      );
    case 'error':
      return (
        <div className="upl warn">
          <span className="upl-label">Upload stopped</span>
          <span className="upl-path">{job.error}</span>
          <button className="small-btn" onClick={() => retryUpload(job.id)}>Retry</button>
          <button className="x" aria-label="Discard" onClick={() => {
            if (confirm('Discard this take from the upload queue? It will not be uploaded.')) dismissUpload(job.id);
          }}>×</button>
        </div>
      );
  }
}

/** Every upload not yet dismissed. */
export default function Uploads({ onGo }: { onGo?: (r: 'settings') => void }) {
  const jobs = useUploads();
  if (jobs.length === 0) return null;
  return (
    <section className="uploads">
      {jobs.map((j) => <UploadLine key={j.id} job={j} onGo={onGo} />)}
    </section>
  );
}
