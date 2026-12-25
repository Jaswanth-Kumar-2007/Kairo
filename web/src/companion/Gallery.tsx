import { MASCOT_MOODS } from '@kairo/contracts';
import { MOOD_LABEL } from './Mascot';
import { Kai, type KaiStyle } from './Kai';
import { FACE_ACTS } from './ActivityDecor';
import './companion.css';

/** Every mascot state on one page (no sign-in needed): used for design review and README screenshots. */
export function MascotGallery() {
  return (
    <div className="comp" data-anim="full" style={{ alignItems: 'stretch', padding: 24, maxWidth: 980, margin: '0 auto', background: 'var(--bg)' }}>
      <h1 style={{ margin: '0 0 4px' }}>Kai, the Kairo companion</h1>
      <p className="muted" style={{ margin: '0 0 18px' }}>All twenty-one states, including the four that follow what you are doing on the computer (video, music, reading, working) and two that react to the site open in your browser (angry in a focus session, a reading nudge otherwise). Motion is CSS only and follows the Animation setting (full, calm, off) and the system “reduce motion” preference.</p>
      <h2 style={{ margin: '22px 0 10px', fontSize: 16 }}>Ring style (default)</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 14 }}>
        {MASCOT_MOODS.map((m) => (
          <figure key={m + 'ring'} style={{ margin: 0, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 8px 10px', textAlign: 'center' }}>
            <div style={{ display: 'grid', placeItems: 'center' }}><Kai style={'ring' as KaiStyle} mood={m} size={116} /></div>
            <figcaption style={{ marginTop: 6 }}><b style={{ textTransform: 'capitalize' }}>{m}</b><div className="muted" style={{ fontSize: 12 }}>{MOOD_LABEL[m]}</div></figcaption>
          </figure>
        ))}
      </div>
      <h2 style={{ margin: '22px 0 10px', fontSize: 16 }}>Orange style (classic)</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 14 }}>
        {MASCOT_MOODS.map((m) => (
          <figure key={m + 'orange'} style={{ margin: 0, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 8px 10px', textAlign: 'center' }}>
            <div style={{ display: 'grid', placeItems: 'center' }}><Kai style={'orange' as KaiStyle} mood={m} size={116} /></div>
            <figcaption style={{ marginTop: 6 }}><b style={{ textTransform: 'capitalize' }}>{m}</b><div className="muted" style={{ fontSize: 12 }}>{MOOD_LABEL[m]}</div></figcaption>
          </figure>
        ))}
      </div>
      <h2 style={{ margin: '22px 0 10px', fontSize: 16 }}>Idle expressions (Kai plays one now and then)</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 14 }}>
        {FACE_ACTS.flatMap((a) => (['ring', 'orange'] as KaiStyle[]).map((st) => (
          <figure key={a + st} style={{ margin: 0, background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 8px 10px', textAlign: 'center' }} data-act-figure={a}>
            <div style={{ display: 'grid', placeItems: 'center' }}><Kai style={st} mood="idle" size={116} act={a} /></div>
            <figcaption style={{ marginTop: 6 }}><b style={{ textTransform: 'capitalize' }}>{a}</b><div className="muted" style={{ fontSize: 12 }}>{st}</div></figcaption>
          </figure>
        )))}
      </div>
    </div>
  );
}
