import { MASCOT_MOODS } from '@kairo/contracts';
import { Mascot, MOOD_LABEL } from './Mascot';
import './companion.css';

/** Every mascot state on one page (no sign-in needed): used for design review and README screenshots. */
export function MascotGallery() {
  return (
    <div className="comp" data-anim="full" style={{ alignItems: 'stretch', padding: 24, maxWidth: 980, margin: '0 auto', background: 'var(--bg)' }}>
      <h1 style={{ margin: '0 0 4px' }}>Kai, the Kairo companion</h1>
      <p className="muted" style={{ margin: '0 0 18px' }}>All eleven states. Motion is CSS only and follows the Animation setting (full, calm, off) and the system “reduce motion” preference.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 14 }}>
        {MASCOT_MOODS.map((m) => (
          <figure key={m} style={{ margin: 0, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 8px 10px', textAlign: 'center' }}>
            <div style={{ display: 'grid', placeItems: 'center' }}><Mascot mood={m} size={116} /></div>
            <figcaption style={{ marginTop: 6 }}><b style={{ textTransform: 'capitalize' }}>{m}</b><div className="muted" style={{ fontSize: 12 }}>{MOOD_LABEL[m]}</div></figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
