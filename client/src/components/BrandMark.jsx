import { useEffect, useState } from 'react';
import { api } from '../lib/api';

const BACKEND_URL = (import.meta.env.VITE_API_URL || '').replace(/\/api$/, '') || 'http://localhost:5001';

export default function BrandMark({ small = false }) {
  const [logoUrl, setLogoUrl] = useState('');
  useEffect(() => {
    api('/public/homepage').then(result => setLogoUrl(result.content.logoUrl || ''))
      .catch(() => setLogoUrl(''));
  }, []);
  return <span className={`brand-mark${small ? ' brand-mark-small' : ''}`}>
    {logoUrl ? <img src={logoUrl.startsWith('/uploads/') ? `${BACKEND_URL}${logoUrl}` : logoUrl} alt="Lish Learning Hub" /> : 'L'}
  </span>;
}
