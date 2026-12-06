import type { ComponentType } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  Clock,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FileType,
  Film,
  Gauge,
  IdCard,
  Inbox,
  Library,
  Link,
  Lock,
  LogOut,
  Maximize2,
  Mail,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  ArrowUpRight,
  Play,
  Presentation,
  QrCode,
  RotateCcw,
  Settings,
  Shield,
  TriangleAlert,
  Undo2,
  Users,
  UserX,
  Wrench,
  X,
  type LucideProps,
} from 'lucide-react';
import { cn } from '@core/lib/cn';
import type { IconName } from '@core/ui/icons/iconNames';

export type { IconName } from '@core/ui/icons/iconNames';

/** Nombres semánticos del portal → iconos de lucide-react (los datos solo conocen `IconName`). */
const icons = {
  shield: Shield,
  users: Users,
  cog: Settings,
  'badge-check': BadgeCheck,
  download: Download,
  play: Play,
  external: ExternalLink,
  check: Check,
  alert: TriangleAlert,
  refresh: RotateCcw,
  qr: QrCode,
  x: X,
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  'arrow-down': ArrowDown,
  lock: Lock,
  presentation: Presentation,
  film: Film,
  link: Link,
  library: Library,
  cloud: Cloud,
  palette: Palette,
  clock: Clock,
  inbox: Inbox,
  gauge: Gauge,
  wrench: Wrench,
  'user-x': UserX,
  mail: Mail,
  'chevron-right': ChevronRight,
  'chevron-left': ChevronLeft,
  maximize: Maximize2,
  'file-spreadsheet': FileSpreadsheet,
  'file-pdf': FileType,
  pause: Pause,
  'log-out': LogOut,
  'id-card': IdCard,
  'chevron-down': ChevronDown,
  'file-text': FileText,
  clipboard: ClipboardCheck,
  copy: Copy,
  undo: Undo2,
  'circle-check': CircleCheck,
  eye: Eye,
  building: Building2,
  'panel-left-close': PanelLeftClose,
  'panel-left-open': PanelLeftOpen,
  'arrow-up-right': ArrowUpRight,
} satisfies Record<IconName, ComponentType<LucideProps>>;

export interface IconProps {
  readonly name: IconName;
  readonly className?: string;
  /** Si se define, el icono es significativo (role="img"); si no, es decorativo. */
  readonly label?: string;
}

/** Icono lucide (trazo 2px). Por defecto 16px; los contenedores fijan el tamaño con `className`. */
export function Icon({ name, className, label }: IconProps) {
  const Glyph = icons[name];
  const a11y = label ? ({ role: 'img', 'aria-label': label } as const) : ({ 'aria-hidden': true } as const);
  return <Glyph strokeWidth={2} focusable="false" className={cn('size-4 shrink-0', className)} {...a11y} />;
}
