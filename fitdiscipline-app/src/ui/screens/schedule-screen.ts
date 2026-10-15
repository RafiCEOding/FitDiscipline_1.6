import { db, newUuid } from '../../data/local/db';
import { DAY_NAMES_ID, type DayOfWeek, type Exercise, type Schedule } from '../../domain/model';

/**
 * ScheduleScreen — kelola jadwal mingguan (BLUEPRINT-PWA.md §7.3).
 * Tab 7 hari + toggle on/off + FAB tambah + hapus.
 * Murni in-app reminder (§5 Opsi B): tidak ada notifikasi/alarm/suara/getar.
 */

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function pad2(n: number): string {
  return `${n}`.padStart(2, '0');
}

export class ScheduleScreen {
  private root: HTMLElement;
  private selectedDay: DayOfWeek = new Date().getDay() as DayOfWeek;
  private exercises: Exercise[] = [];
  private schedules: Schedule[] = [];
  private destroyed = false;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'schedule';
    container.appendChild(this.root);
  }

  async start(): Promise<void> {
    this.exercises = await db.exercises.toArray();
    await this.reload();
  }

  destroy(): void {
    this.destroyed = true;
    this.root.remove();
  }

  private async reload(): Promise<void> {
    if (this.destroyed) return;
    // JANGAN orderBy('hour'): 'hour' bukan index Dexie (schema: id,
    // exerciseId, dayOfWeek, isEnabled) -> orderBy melempar dan layar kosong.
    // Ambil semua lalu urutkan di memori (forDay() sudah mengurutkan).
    this.schedules = await db.schedules.toArray();
    this.render();
  }

  private forDay(day: DayOfWeek): Schedule[] {
    return this.schedules
      .filter((s) => s.dayOfWeek === day)
      .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
  }

  private exerciseName(id: string): string {
    return this.exercises.find((e) => e.id === id)?.name ?? id;
  }

  private render(): void {
    const tabs = ([0, 1, 2, 3, 4, 5, 6] as DayOfWeek[])
      .map(
        (d) => `
        <button type="button" class="tab${d === this.selectedDay ? ' tab--active' : ''}"
          data-day="${d}" role="tab" aria-selected="${d === this.selectedDay}">${DAY_NAMES_ID[d].slice(0, 3)}</button>`,
      )
      .join('');

    const list = this.forDay(this.selectedDay);
    const cards =
      list.length === 0
        ? `<section class="card"><p class="card__subtitle">Belum ada jadwal untuk ${DAY_NAMES_ID[this.selectedDay]}.</p></section>`
        : list
            .map(
              (s) => `
          <section class="card" style="display:flex;align-items:center;gap:12px;">
            <div style="flex:1;">
              <h2 class="card__title">${escapeHtml(this.exerciseName(s.exerciseId))}</h2>
              <p class="card__subtitle">${pad2(s.hour)}:${pad2(s.minute)} · ${s.isEnabled ? 'Aktif' : 'Nonaktif'}</p>
            </div>
            <button type="button" class="btn ${s.isEnabled ? 'btn--primary' : 'btn--ghost'}"
              data-toggle="${s.id}" style="min-height:36px;">${s.isEnabled ? 'On' : 'Off'}</button>
            <button type="button" class="btn btn--ghost" data-del="${s.id}"
              style="min-height:36px;color:#dc2626;border-color:#dc2626;">Hapus</button>
          </section>`,
            )
            .join('');

    const exerciseOptions = this.exercises
      .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)}</option>`)
      .join('');

    this.root.innerHTML = `
      <section class="card">
        <h2 class="card__title">Jadwal Latihan</h2>
        <p class="card__subtitle">Pengingat muncul di Home saat app dibuka. Tanpa notifikasi &amp; tanpa bunyi.</p>
      </section>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;" role="tablist" aria-label="Pilih hari">
        ${tabs}
      </div>
      ${cards}
      <section class="card">
        <h2 class="card__title">Tambah Jadwal (${DAY_NAMES_ID[this.selectedDay]})</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:14px;">Olahraga
            <select id="sch-ex">
              ${exerciseOptions}
            </select>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:14px;">Jam
            <input id="sch-hour" type="number" min="0" max="23" value="19" style="width:72px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:14px;">Menit
            <input id="sch-min" type="number" min="0" max="59" value="0" style="width:72px;" />
          </label>
          <button type="button" class="btn btn--accent" id="sch-add">+ Tambah</button>
        </div>
      </section>`;

    this.root.querySelectorAll<HTMLButtonElement>('[data-day]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDay = Number(btn.dataset.day) as DayOfWeek;
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => void this.toggle(btn.dataset.toggle ?? ''));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => void this.remove(btn.dataset.del ?? ''));
    });
    this.root.querySelector('#sch-add')?.addEventListener('click', () => void this.add());
  }

  private async add(): Promise<void> {
    const exSel = this.root.querySelector<HTMLSelectElement>('#sch-ex');
    const hIn = this.root.querySelector<HTMLInputElement>('#sch-hour');
    const mIn = this.root.querySelector<HTMLInputElement>('#sch-min');
    const exerciseId = exSel?.value ?? this.exercises[0]?.id ?? 'PUSH_UP';
    const hour = Math.max(0, Math.min(23, Number(hIn?.value ?? 19)));
    const minute = Math.max(0, Math.min(59, Number(mIn?.value ?? 0)));
    const item: Schedule = {
      id: newUuid(),
      exerciseId,
      dayOfWeek: this.selectedDay,
      hour: Number.isNaN(hour) ? 19 : hour,
      minute: Number.isNaN(minute) ? 0 : minute,
      isEnabled: true,
      createdAt: Date.now(),
    };
    await db.schedules.put(item);
    await this.reload();
  }

  private async toggle(id: string): Promise<void> {
    const s = await db.schedules.get(id);
    if (!s) return;
    await db.schedules.update(id, { isEnabled: !s.isEnabled });
    await this.reload();
  }

  private async remove(id: string): Promise<void> {
    await db.schedules.delete(id);
    await this.reload();
  }
}
