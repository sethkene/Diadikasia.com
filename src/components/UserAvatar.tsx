import React, { useEffect, useState } from 'react';
import {
  markAvatarUrlFailed,
  resolveAvatarUrl,
  subscribeAvatarRegistry,
} from '../utils/avatar';
import { getInitials } from '../utils/format';

interface UserAvatarProps {
  name: string;
  userId?: string;
  avatarUrl?: string;
  sizeClass?: string;
  bgClass?: string;
  className?: string;
  children?: React.ReactNode;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  userId,
  avatarUrl,
  sizeClass = 'w-11 h-11 text-sm',
  bgClass = 'bg-teal-600 text-white',
  className = '',
  children,
}) => {
  const [, setTick] = useState(0);

  useEffect(() => {
    return subscribeAvatarRegistry(() => {
      setTick((t) => t + 1);
    });
  }, []);

  const resolvedUrl = resolveAvatarUrl({ userId, avatarUrl });

  return (
    <div className={`relative shrink-0 ${sizeClass} ${className}`}>
      <div
        className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center font-display font-bold select-none ${bgClass}`}
      >
        {resolvedUrl ? (
          <img
            src={resolvedUrl}
            alt={name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => markAvatarUrlFailed(resolvedUrl)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{getInitials(name)}</span>
        )}
      </div>
      {children}
    </div>
  );
};
