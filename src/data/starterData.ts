import type {Note, Notebook} from '../types/notebook';
import {htmlToPlainText} from '../utils/exportUtils';

export function createStarterData(now = Date.now()): {
  notebooks: Notebook[];
  notes: Note[];
} {
  const labNotebookId = 'nb_lab_bench';
  const officeNotebookId = 'nb_office_notes';

  const notebooks: Notebook[] = [
    {
      id: labNotebookId,
      name: 'Lab Bench',
      color: 'cyan',
      icon: 'flask',
      createdAt: now - 3600_000 * 24,
      updatedAt: now - 1800_000,
    },
    {
      id: officeNotebookId,
      name: 'Office Notes',
      color: 'slate',
      icon: 'clipboard',
      createdAt: now - 3600_000 * 48,
      updatedAt: now - 3600_000 * 2,
    },
  ];

  const welcomeHtml = `
<h2>100% Offline, Local &amp; Private</h2>
<p>Everything in <strong>Local Note</strong> stays in your browser's local IndexedDB storage—no cloud servers, no accounts, and zero external requests.</p>
<h3>Quick Keyboard Shortcuts</h3>
<ul>
  <li><p><strong>Subscript (x<sub>2</sub>):</strong> Press <code>Ctrl + ,</code> (or <code>Cmd + ,</code> on Mac) to write H<sub>2</sub>O, C<sub>6</sub>H<sub>12</sub>O<sub>6</sub>, or SO<sub>4</sub><sup>2-</sup>.</p></li>
  <li><p><strong>Superscript (x<sup>2</sup>):</strong> Press <code>Ctrl + .</code> (or <code>Cmd + .</code> on Mac) for charges like Fe<sup>3+</sup> and scientific notation like 1.0 × 10<sup>-5</sup>.</p></li>
  <li><p><strong>Special Symbols (Ω / π):</strong> Click the <strong>Symbols</strong> button in the toolbar to insert →, ⇌, Δ, °C, µL, Greek letters, and Unicode scripts in one click.</p></li>
</ul>
<h3>Getting Started Checklist</h3>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Try editing a chemical formula or inserting a table</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Set an optional local Passphrase / PIN in <strong>Security</strong> to encrypt notes with AES-GCM</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Export an encrypted <code>.json</code> backup for safekeeping</p></div></li>
</ul>
`.trim();

  const reactionHtml = `
<h2>Buffer &amp; Esterification Log</h2>
<p><strong>Target Reaction:</strong> CH<sub>3</sub>COOH + C<sub>2</sub>H<sub>5</sub>OH ⇌ CH<sub>3</sub>COOC<sub>2</sub>H<sub>5</sub> + H<sub>2</sub>O &nbsp;(ΔH° ≈ −3.6 kJ·mol<sup>−1</sup>)</p>
<p><strong>Conditions:</strong> Reflux at 78 °C with catalytic H<sub>2</sub>SO<sub>4</sub> (0.5 mL) for 45 min; monitor aliquot volume (250 µL) via GC.</p>
<h3>Reagent Stoichiometry</h3>
<table>
  <tbody>
    <tr>
      <th><p>Reagent</p></th>
      <th><p>Formula</p></th>
      <th><p>MW (g/mol)</p></th>
      <th><p>Amount</p></th>
      <th><p>Equiv.</p></th>
    </tr>
    <tr>
      <td><p>Acetic acid</p></td>
      <td><p>CH<sub>3</sub>COOH</p></td>
      <td><p>60.05</p></td>
      <td><p>6.01 g (100 mmol)</p></td>
      <td><p>1.00</p></td>
    </tr>
    <tr>
      <td><p>Ethanol (anhyd.)</p></td>
      <td><p>C<sub>2</sub>H<sub>5</sub>OH</p></td>
      <td><p>46.07</p></td>
      <td><p>9.21 g (200 mmol)</p></td>
      <td><p>2.00</p></td>
    </tr>
    <tr>
      <td><p>Sodium sulfate (drying)</p></td>
      <td><p>Na<sub>2</sub>SO<sub>4</sub></p></td>
      <td><p>142.04</p></td>
      <td><p>5.0 g</p></td>
      <td><p>—</p></td>
    </tr>
  </tbody>
</table>
<blockquote><p><strong>Safety Note:</strong> Neutralize aqueous wash with saturated NaHCO<sub>3</sub> until CO<sub>2</sub> evolution (↑) ceases (pH 7.0 ± 0.2).</p></blockquote>
`.trim();

  const notes: Note[] = [
    {
      id: 'note_welcome_shortcuts',
      notebookId: officeNotebookId,
      title: 'Welcome & Quick Shortcuts',
      contentHtml: welcomeHtml,
      plainText: htmlToPlainText(welcomeHtml),
      createdAt: now - 3600_000 * 3,
      updatedAt: now - 1800_000,
      trashedAt: null,
    },
    {
      id: 'note_lab_reaction_template',
      notebookId: labNotebookId,
      title: 'Lab Reaction Template',
      contentHtml: reactionHtml,
      plainText: htmlToPlainText(reactionHtml),
      createdAt: now - 3600_000 * 6,
      updatedAt: now - 3600_000,
      trashedAt: null,
    },
  ];

  return {notebooks, notes};
}
