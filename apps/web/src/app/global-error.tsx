'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="font-sans antialiased bg-gray-50 text-gray-900 flex items-center justify-center min-h-screen p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 border text-center">
          <div className="text-4xl mb-4">🚨</div>
          <h2 className="text-xl font-bold mb-2">Application Error</h2>
          <p className="text-sm text-gray-600 mb-6 break-words">
            {error.message || 'An error occurred while loading the application.'}
          </p>
          <button
            onClick={() => reset()}
            className="px-6 py-2.5 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700 shadow-md"
          >
            Reload Page
          </button>
        </div>
      </body>
    </html>
  );
}
