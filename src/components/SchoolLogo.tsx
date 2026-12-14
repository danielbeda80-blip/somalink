import React, { useEffect, useState } from 'react';

export const DEFAULT_SCHOOL_LOGO = '/src/assets/images/brightstar_official_crest_1797250671050.jpg';

interface SchoolLogoProps {
  logoUrl?: string;
  schoolName?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const SchoolLogo: React.FC<SchoolLogoProps> = ({
  logoUrl,
  schoolName = 'Brightstar Integrated Secondary School',
  size = 'md',
}) => {
  const [imgError, setImgError] = useState(false);
  const resolvedUrl = logoUrl?.trim() || DEFAULT_SCHOOL_LOGO;

  useEffect(() => {
    setImgError(false);
  }, [resolvedUrl]);

  const dims =
    size === 'sm' ? 'w-10 h-10' : size === 'lg' ? 'w-16 h-16' : 'w-12 h-12';

  if (resolvedUrl && !imgError) {
    return (
      <img
        src={resolvedUrl}
        alt={`${schoolName} official emblem`}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${dims} rounded-lg object-contain border border-blue-200 dark:border-blue-800 bg-white p-0.5 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-lg bg-blue-900 text-white border border-blue-700/60 flex items-center justify-center shrink-0`}
      title="Brightstar Official Emblem"
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        className="w-7 h-7"
        aria-label="Brightstar Crest"
      >
        <path
          d="M20 4L33 9.5V19.5C33 27.6 27.5 34.4 20 36.5C12.5 34.4 7 27.6 7 19.5V9.5L20 4Z"
          stroke="currentColor"
          strokeWidth="2"
          fill="#1E3A8A"
        />
        <path
          d="M20 10L22.1 15.2L27.7 15.6L23.4 19.2L24.8 24.6L20 21.7L15.2 24.6L16.6 19.2L12.3 15.6L17.9 15.2L20 10Z"
          fill="#FFFFFF"
        />
      </svg>
    </div>
  );
};
