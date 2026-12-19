'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';

export default function PublicReceipt() {
  const params = useParams();
  const router = useRouter();

  useEffect(() => {
    if (params.id) {
      router.replace(`/farmer/receipt/${params.id}`);
    }
  }, [params.id, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600 mx-auto mb-3"></div>
        <p className="text-sm font-semibold text-gray-600">Loading Official Anti-Corruption Receipt…</p>
      </div>
    </div>
  );
}
