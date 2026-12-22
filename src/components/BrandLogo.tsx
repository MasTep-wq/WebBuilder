import React, { useId } from 'react';

interface BrandMarkProps {
  className?: string;
  size?: number;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ className = '', size = 32 }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `lp-bg-${uid}`;
  const shineId = `lp-shine-${uid}`;
  const nibId = `lp-nib-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#14B8A6" />
          <stop offset="50%" stopColor="#0F766E" />
          <stop offset="100%" stopColor="#134E4A" />
        </linearGradient>
        <linearGradient id={shineId} x1="8" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={nibId} x1="20" y1="12" x2="36" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#CCFBF1" />
          <stop offset="100%" stopColor="#5EEAD4" />
        </linearGradient>
      </defs>

      {/* Rounded editorial tile */}
      <rect x="2" y="2" width="44" height="44" rx="12" fill={`url(#${bgId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="42.5"
        height="42.5"
        rx="11.25"
        stroke="#FFFFFF"
        strokeOpacity="0.2"
        strokeWidth="1.5"
      />
      {/* Subtle top sheen */}
      <path
        d="M14 2H34C40.6274 2 46 7.37258 46 14V18C34 15 16 19 2 25V14C2 7.37258 7.37258 2 14 2Z"
        fill={`url(#${shineId})`}
      />

      {/* Crisp geometric "L" press block / editorial sheet */}
      <path
        d="M13.5 13C13.5 11.8954 14.3954 11 15.5 11H19.5C20.6046 11 21.5 11.8954 21.5 13V29.5H32.5C33.6046 29.5 34.5 30.3954 34.5 31.5V34.5C34.5 35.6046 33.6046 36.5 32.5 36.5H15.5C14.3954 36.5 13.5 35.6046 13.5 34.5V13Z"
        fill="#FFFFFF"
      />

      {/* Editorial fountain-nib / folded page accent forming the "P" pulse */}
      <path
        d="M24.5 12.2C24.5 11.5373 25.0373 11 25.7 11H30.2C33.6794 11 36.5 13.8206 36.5 17.3C36.5 20.7794 33.6794 23.6 30.2 23.6H25.7C25.0373 23.6 24.5 23.0627 24.5 22.4V12.2Z"
        fill={`url(#${nibId})`}
      />
      <circle cx="30" cy="17.3" r="2.2" fill="#0F766E" />
    </svg>
  );
};

interface BrandLogoProps {
  size?: number;
  compact?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 32,
  compact = false,
  className = '',
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <BrandMark size={size} />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-extrabold font-display tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
          Loka<span className="text-teal-700 dark:text-teal-400">Press</span>
        </span>
        {!compact && (
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.22em] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
            Studio
          </span>
        )}
      </span>
    </span>
  );
};
