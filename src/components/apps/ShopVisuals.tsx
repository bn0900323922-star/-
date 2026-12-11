import React from 'react';
import { ProductShape } from '../../data/shopCatalog';

interface ProductPhotoProps {
  imageUrl?: string;
  alt: string;
  productId?: string;
  shape?: ProductShape;
  tagLabel?: string;
  accentColor?: string;
  bgTint?: string;
  className?: string;
}

export const ProductPhoto: React.FC<ProductPhotoProps> = ({
  imageUrl,
  alt,
  bgTint = '#f4f4f5',
  className = 'w-full aspect-square',
}) => {
  return (
    <div
      style={{ backgroundColor: bgTint }}
      className={`${className} overflow-hidden relative`}
    >
      <img
        src={imageUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        className="w-full h-full object-cover object-center transition-transform duration-200 group-hover:scale-[1.03]"
      />
    </div>
  );
};

export interface ShippingAddressCardProps {
  recipient: string;
  phone?: string;
  districtName: string;
  streetDetail: string;
  isDefault?: boolean;
  isGpsSynced?: boolean;
  compact?: boolean;
}

export const ShippingAddressCard: React.FC<ShippingAddressCardProps> = ({
  recipient,
  phone,
  districtName,
  streetDetail,
  isDefault = false,
  isGpsSynced = false,
  compact = false,
}) => {
  return (
    <div
      className={`rounded-xl border border-stone-200/90 bg-stone-50/90 select-text ${
        compact ? 'px-3 py-2 space-y-1' : 'px-3.5 py-2.5 space-y-1.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0 font-bold text-stone-900">
          <span className="truncate">{recipient}</span>
          {phone && <span className="text-stone-500 font-semibold tabular-nums shrink-0">{phone}</span>}
          {isGpsSynced && (
            <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold shrink-0">
              定位同步
            </span>
          )}
        </div>
        {isDefault && (
          <span className="text-[10.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
            预设地址
          </span>
        )}
      </div>
      <div className="text-[11.5px] text-stone-600 leading-snug break-words">
        {districtName} {streetDetail}
      </div>
    </div>
  );
};
