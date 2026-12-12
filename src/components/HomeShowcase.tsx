import { useState, type FormEvent } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, QrCode, Search } from 'lucide-react';
import { encode } from '@/lib/api';
import heroUltrasound from '@/assets/hero-ultrasound.png.asset.json';
import heroLab from '@/assets/hero-biomed-lab.png.asset.json';
import ultrago from '@/assets/device-ultrago-200.png.asset.json';
import monitor from '@/assets/device-monitor-icu.png.asset.json';
import ventilator from '@/assets/device-ventilator.png.asset.json';

const slides = [
  {
    title: 'Reporta fallas en equipo médico', description: 'Identifica el equipo, registra la incidencia y sigue la visita técnica desde el portal del hospital.',
    image: heroUltrasound.url, action: 'Reportar una falla', to: '/equipo',
  },
  {
    title: 'Coordina cada visita de servicio', description: 'Revisa los reportes, aprueba las órdenes de trabajo y programa las visitas de tu equipo técnico.',
    image: heroLab.url, action: 'Abrir panel de servicio', to: '/panel',
  },
];
const equipment = [
  { name: 'UltraGo 200', label: 'Ultrasonido portátil', image: ultrago.url, serial: 'UG2-001847' },
  { name: 'Monitor multiparámetro V12', label: 'Monitor de signos vitales', image: monitor.url },
  { name: 'RespiraPro S4', label: 'Ventilador mecánico', image: ventilator.url },
];

export function HomeShowcase({ onNavigate, demo }: { onNavigate: (path: string) => void; demo: boolean }) {
  const [slideIndex, setSlide] = useState(0);
  const slide = slides[slideIndex] ?? slides[0]!;
  function quickLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const serial = String(new FormData(event.currentTarget).get('serial')).trim();
    if (serial) onNavigate(`/serie/${encode(serial)}`);
  }
  return <>
    <section className="relative isolate overflow-hidden bg-brand-navy text-white" aria-label="Portal de servicio biomédico">
      <img key={slide.image} src={slide.image} alt="" fetchPriority="high" className="absolute inset-0 -z-20 h-full w-full object-cover object-[60%_center]" />
      <div className="absolute inset-0 -z-10 bg-linear-to-r from-brand-navy via-brand-navy/88 to-brand-navy/28" aria-hidden />
      <div className="mx-auto flex min-h-[31rem] max-w-7xl flex-col justify-center px-4 py-16 sm:min-h-[35rem] sm:px-6 lg:px-8">
        <div className="max-w-[38rem]">
          <h1 className="font-display text-[clamp(3.15rem,7vw,5.35rem)] leading-[0.93] font-extrabold tracking-tight text-balance uppercase">{slide.title}</h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-100">{slide.description}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button className="action px-6 py-3.5" onClick={() => onNavigate(slide.to)}>
              {slide.action} <ArrowRight size={18} aria-hidden />
            </button>
            {demo && slideIndex === 0 && <button className="action-secondary px-5" onClick={() => onNavigate('/r/demo-ultrago-200-ug2-001847')}>
              <QrCode size={18} aria-hidden /> Probar QR demo
            </button>}
          </div>
          <div className="mt-7 flex items-center gap-2 text-sm text-slate-200">
            <button onClick={() => setSlide((slideIndex + slides.length - 1) % slides.length)}
              className="inline-flex size-11 items-center justify-center rounded-lg border border-white/40 hover:bg-white/15"
              aria-label="Diapositiva anterior"><ChevronLeft size={20} aria-hidden /></button>
            <span aria-live="polite">{slideIndex + 1} de {slides.length}</span>
            <button onClick={() => setSlide((slideIndex + 1) % slides.length)}
              className="inline-flex size-11 items-center justify-center rounded-lg border border-white/40 hover:bg-white/15"
              aria-label="Siguiente diapositiva"><ChevronRight size={20} aria-hidden /></button>
          </div>
        </div>
      </div>
    </section>
    <section className="bg-surface-studio">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <form onSubmit={quickLookup} className="grid items-end gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:p-6">
          <label className="field-label">Identificar equipo por número de serie
            <input className="field" name="serial" autoComplete="off" maxLength={100} required placeholder={demo ? 'UG2-001847' : 'Número de serie del equipo'} />
          </label>
          <button className="action min-h-12" type="submit"><Search size={17} aria-hidden /> Buscar equipo</button>
        </form>
      </div>
    </section>
    {demo && <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8" aria-labelledby="equipment-heading">
      <h2 id="equipment-heading" className="font-display text-4xl leading-tight font-bold text-brand-navy">Equipos de referencia</h2>
      <div className="mt-5 grid gap-6 md:grid-cols-3">
        {equipment.map(item => <article className="overflow-hidden rounded-xl border border-slate-200 bg-white" key={item.name}>
          <img src={item.image} alt={item.label} width={600} height={450} loading="lazy"
            className="aspect-[4/3] w-full bg-surface-studio object-contain" />
          <div className="p-5"><h3 className="font-display text-2xl font-bold">{item.name}</h3><p className="text-slate-600">{item.label}</p>
            {item.serial && <button className="text-link mt-3" onClick={() => onNavigate(`/serie/${item.serial}`)}>Abrir equipo de demostración</button>}
          </div>
        </article>)}
      </div>
    </section>}
  </>;
}
