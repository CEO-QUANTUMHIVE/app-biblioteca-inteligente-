import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleButtonProps {
  compact?: boolean;
  className?: string;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      aria-pressed={isDark}
      data-testid="theme-toggle"
      className={`inline-flex min-h-[44px] ${
        compact ? 'min-w-[44px] justify-center px-2.5' : 'px-3.5'
      } items-center gap-2 rounded-xl border border-[#1A1B1E]/15 bg-white text-xs font-semibold text-[#1A1B1E] whitespace-nowrap shrink-0 transition-colors hover:bg-[#F2EFE9] dark:border-white/15 dark:bg-[#1A1C21] dark:text-[#F4F2ED] dark:hover:bg-[#24272E] ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
      )}
      {!compact && <span>{isDark ? 'Modo claro' : 'Modo oscuro'}</span>}
    </button>
  );
};
