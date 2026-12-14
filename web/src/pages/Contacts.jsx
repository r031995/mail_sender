import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, Upload, Download, Plus, Search, Filter, ListPlus, Tag, Ban, Trash2, Pencil, FileSpreadsheet, Check, X, Mail, Phone, Globe, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { get, post, put, patch, del, api, fmt } from '../lib/api';
import { CONTACT_STATUS, ENROLL_STATUS } from '../lib/labels';
import { Card, Button, Badge, Loading, Empty, Input, Textarea, Select, Field, Modal, Drawer, PageHeader, Confirm, cx, useAsync } from '../components/ui';

const COLORS = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#64748b'];
const OP_LABELS = { contains: 'содержит', not_contains: 'не содержит', equals: 'равно', not_equals: 'не равно', empty: 'пусто', not_empty: 'не пусто', in: 'входит в', not_in: 'не входит в', never: 'никогда', older_than_days: 'больше N дней назад', within_days: 'за последние N дней', is_true: 'да', is_false: 'нет' };
const IMPORT_LABELS = { email: 'Email', company: 'Компания', contact_name: 'Контактное лицо', type: 'Тип бизнеса', priority: 'Приоритет', phone: 'Телефон', address: 'Адрес', district: 'Район', website: 'Сайт', tags: 'Теги', notes: 'Заметки' };

// ===== Сегменты =====
function RuleRow({ rule, fields, ops, lists, onChange, onRemove }) {
  const f = fields[rule.field] || {};
  const kindOps = ops[f.kind] || [];
  const needsValue = !['empty', 'not_empty', 'never', 'is_true', 'is_false'].includes(rule.op);
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
      <Select value={rule.field} onChange={e => { const nf = fields[e.target.value]; onChange({ field: e.target.value, op: ops[nf.kind][0], value: '' }); }}>
        {Object.entries(fields).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
      </Select>
      <Select value={rule.op} onChange={e => onChange({ ...rule, op: e.target.value })}>{kindOps.map(o => <option key={o} value={o}>{OP_LABELS[o]}</option>)}</Select>
      {!needsValue ? <div /> : f.kind === 'list'
        ? <Select value={rule.value} onChange={e => onChange({ ...rule, value: e.target.value })}><option value="">— список —</option>{lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
        : rule.field === 'status'
          ? <Select value={rule.value} onChange={e => onChange({ ...rule, value: e.target.value })}><option value="">—</option>{Object.entries(CONTACT_STATUS).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</Select>
          : <Input type={f.kind === 'date' ? 'number' : 'text'} value={rule.value} placeholder={f.kind === 'date' ? 'дней' : 'значение'} onChange={e => onChange({ ...rule, value: e.target.value })} />}
      <Button variant="ghost" size="icon" icon={X} onClick={onRemove} />
    </div>
  );
}

function SegmentModal({ seg, meta, lists, onClose, onSaved }) {
  const [v, setV] = useState(seg);
  const [prev, setPrev] = useState(null);
  useEffect(() => setV(seg), [seg]);
  useEffect(() => {
    if (!v) return;
    const t = setTimeout(() => post('/segments/preview', { rules: v.rules }).then(setPrev).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [v?.rules]);
  if (!v) return null;
  const setRules = r => setV({ ...v, rules: { ...v.rules, ...r } });
  const conds = v.rules.conditions;
  const save = async () => {
    if (!v.name.trim()) return toast.error('Введите название');
    if (v.id) await put(`/segments/${v.id}`, v); else await post('/segments', v);
    toast.success('Сегмент сохранён'); onSaved(); onClose();
  };
  return (
    <Modal open onClose={onClose} title={v.id ? 'Сегмент' : 'Новый сегмент'} sub="Сегмент обновляется сам: новые подходящие контакты попадают в него автоматически" width="max-w-2xl"
      footer={<>{v.id && <Button variant="danger" className="mr-auto" icon={Trash2} onClick={async () => { await del(`/segments/${v.id}`); onSaved(); onClose(); }}>Удалить</Button>}<Button onClick={onClose}>Отмена</Button><Button variant="primary" onClick={save}>Сохранить</Button></>}>
      <div className="space-y-4">
        <Field label="Название"><Input value={v.name} onChange={e => setV({ ...v, name: e.target.value })} placeholder="Например, Салоны без ответа 30 дней" /></Field>
        <div className="flex items-center gap-2 text-sm">Контакты, у которых
          <Select className="w-auto" value={v.rules.match} onChange={e => setRules({ match: e.target.value })}><option value="all">все условия</option><option value="any">любое условие</option></Select>
        </div>
        <div className="space-y-2">
          {conds.map((r, i) => <RuleRow key={i} rule={r} fields={meta.fields} ops={meta.ops} lists={lists} onChange={nr => setRules({ conditions: conds.map((x, k) => k === i ? nr : x) })} onRemove={() => setRules({ conditions: conds.filter((_, k) => k !== i) })} />)}
          <Button size="sm" icon={Plus} onClick={() => setRules({ conditions: [...conds, { field: 'type', op: 'contains', value: '' }] })}>Условие</Button>
        </div>
        <div className="rounded-xl border border-line bg-panel-2/50 p-4">
          <div className="text-sm">Подходит активных контактов: <b className="tabular">{prev ? fmt.n(prev.count) : '…'}</b></div>
          {prev?.sample?.length > 0 && <div className="mt-2 space-y-1">{prev.sample.map(s => <div key={s.id} className="truncate text-xs text-ink-2">{s.company || '—'} · {s.email}{s.type ? ` · ${s.type}` : ''}</div>)}</div>}
        </div>
      </div>
    </Modal>
  );
}

// ===== Импорт =====
function ImportModal({ open, onClose, lists, onDone }) {
  const [stage, setStage] = useState(null);
  const [mapping, setMapping] = useState({});
  const [opts, setOpts] = useState({ listId: '', newListName: '', tags: '', update: false });
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef();
  useEffect(() => { if (!open) { setStage(null); setOpts({ listId: '', newListName: '', tags: '', update: false }); } }, [open]);
  const upload = async file => {
    if (!file) return;
    setBusy(true);
    try { const fd = new FormData(); fd.append('file', file); const r = await api('/contacts/import/stage', { method: 'POST', form: fd }); setStage({ ...r, name: file.name }); setMapping(r.mapping); setOpts(o => ({ ...o, newListName: file.name.replace(/\.\w+$/, '') })); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const commit = async () => {
    if (!Object.values(mapping).includes('email')) return toast.error('Укажите, в какой колонке email');
    setBusy(true);
    try {
      const r = await post('/contacts/import/commit', { id: stage.id, mapping, listId: opts.listId === 'new' ? null : opts.listId || null, newListName: opts.listId === 'new' ? opts.newListName : null, tags: opts.tags.split(',').map(s => s.trim()).filter(Boolean), update: opts.update });
      toast.success(`Готово: новых ${r.added}, обновлено ${r.updated}, пропущено ${r.skipped}`); onDone(); onClose();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Импорт контактов" sub={stage ? `${stage.name} · строк: ${fmt.n(stage.total)}` : 'Excel (.xlsx) или CSV. Первая строка — заголовки.'} width="max-w-3xl"
      footer={stage && <><Button onClick={() => setStage(null)}>Другой файл</Button><Button variant="primary" icon={Check} loading={busy} onClick={commit}>Импортировать {fmt.n(stage.total)}</Button></>}>
      {!stage ? (
        <div onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}
          onClick={() => fileRef.current.click()}
          className={cx('grid cursor-pointer place-items-center rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors duration-150', drag ? 'border-accent bg-accent-soft' : 'border-line hover:border-ink-3')}>
          <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt" hidden onChange={e => upload(e.target.files[0])} />
          {busy ? <Loading /> : <><FileSpreadsheet className="mb-3 size-8 text-ink-3" /><div className="text-sm font-medium">Перетащите файл сюда или нажмите, чтобы выбрать</div><div className="mt-1 text-xs text-ink-3">Повторы по email не создаются</div></>}
        </div>
      ) : (
        <div className="space-y-5">
          <div>
            <div className="mb-2 text-[13px] font-medium text-ink-2">Какие колонки куда</div>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <thead><tr className="bg-panel-2/60">{stage.headers.map((h, i) => (
                  <th key={i} className="min-w-40 border-b border-line p-2 text-left align-top font-normal">
                    <div className="mb-1.5 truncate text-xs text-ink-3">{h || `Колонка ${i + 1}`}</div>
                    <Select value={mapping[i] || ''} onChange={e => setMapping({ ...mapping, [i]: e.target.value })} className={cx(mapping[i] && 'border-accent')}>
                      <option value="">Пропустить</option>{Object.entries(IMPORT_LABELS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                    </Select>
                  </th>))}</tr></thead>
                <tbody>{stage.sample.map((r, ri) => <tr key={ri}>{stage.headers.map((_, i) => <td key={i} className={cx('max-w-56 truncate border-b border-line px-2 py-1.5 text-xs', mapping[i] ? 'text-ink' : 'text-ink-3')}>{r[i]}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Добавить в список">
              <Select value={opts.listId} onChange={e => setOpts({ ...opts, listId: e.target.value })}><option value="">Не добавлять</option><option value="new">+ Новый список</option>{lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
            </Field>
            {opts.listId === 'new' && <Field label="Название нового списка"><Input value={opts.newListName} onChange={e => setOpts({ ...opts, newListName: e.target.value })} /></Field>}
            <Field label="Теги" hint="Через запятую"><Input value={opts.tags} onChange={e => setOpts({ ...opts, tags: e.target.value })} placeholder="импорт, декабрь" /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={opts.update} onChange={e => setOpts({ ...opts, update: e.target.checked })} className="accent-[var(--accent)]" />Обновлять данные у контактов, которые уже есть</label>
        </div>
      )}
    </Modal>
  );
}

// ===== Карточка контакта =====
function ContactDrawer({ id, onClose, onChanged }) {
  const { data: c, loading, reload } = useAsync(() => id ? get(`/contacts/${id}`) : null, [id]);
  const [edit, setEdit] = useState(null);
  const [tag, setTag] = useState('');
  useEffect(() => setEdit(null), [id]);
  const save = async p => { await patch(`/contacts/${id}`, p); reload(); onChanged(); };
  return (
    <Drawer open={!!id} onClose={onClose} title={c?.company || c?.email || 'Контакт'}>
      {loading || !c ? <Loading /> : (
        <div className="space-y-6 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Select className="w-auto" value={c.status} onChange={e => save({ status: e.target.value })}>{Object.entries(CONTACT_STATUS).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</Select>
            {c.lists.map(l => <Badge key={l.id}><span className="size-1.5 rounded-full" style={{ background: l.color }} />{l.name}</Badge>)}
          </div>
          {edit ? (
            <div className="space-y-3">
              {[['company', 'Компания'], ['contact_name', 'Контактное лицо'], ['type', 'Тип бизнеса'], ['phone', 'Телефон'], ['address', 'Адрес'], ['district', 'Район'], ['website', 'Сайт'], ['priority', 'Приоритет']].map(([k, l]) => (
                <Field key={k} label={l}><Input value={edit[k] || ''} onChange={e => setEdit({ ...edit, [k]: e.target.value })} /></Field>
              ))}
              <div className="flex gap-2"><Button variant="primary" onClick={async () => { await save(edit); setEdit(null); toast.success('Сохранено'); }}>Сохранить</Button><Button onClick={() => setEdit(null)}>Отмена</Button></div>
            </div>
          ) : (
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2"><Mail className="size-4 text-ink-3" />{c.email}</div>
              {c.phone && <div className="flex items-center gap-2"><Phone className="size-4 text-ink-3" /><a href={`tel:${c.phone}`} className="hover:underline">{c.phone}</a></div>}
              {c.website && <div className="flex items-center gap-2"><Globe className="size-4 text-ink-3" /><a href={c.website.startsWith('http') ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer" className="truncate hover:underline">{c.website}</a></div>}
              {c.address && <div className="flex items-center gap-2"><MapPin className="size-4 text-ink-3" />{c.address}{c.district ? `, ${c.district}` : ''}</div>}
              {c.type && <div className="text-ink-2">{c.type}{c.contact_name ? ` · ${c.contact_name}` : ''}</div>}
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit(c)}>Изменить данные</Button>
            </div>
          )}
          <div>
            <div className="mb-2 text-[13px] font-medium text-ink-2">Теги</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {c.tags.map(t => <Badge key={t} tone="violet">{t}<button onClick={() => save({ tags: c.tags.filter(x => x !== t) })}><X className="size-3" /></button></Badge>)}
              <form onSubmit={e => { e.preventDefault(); if (tag.trim() && !c.tags.includes(tag.trim())) save({ tags: [...c.tags, tag.trim()] }); setTag(''); }}>
                <Input className="h-7 w-32 text-xs" placeholder="+ тег" value={tag} onChange={e => setTag(e.target.value)} />
              </form>
            </div>
          </div>
          <Field label="Заметки"><Textarea rows={3} defaultValue={c.notes || ''} key={c.id} onBlur={e => e.target.value !== (c.notes || '') && save({ notes: e.target.value })} placeholder="Например: звонил, просили перезвонить в январе" /></Field>
          {c.enrollments.length > 0 && (
            <div>
              <div className="mb-2 text-[13px] font-medium text-ink-2">Кампании</div>
              <div className="space-y-1.5">{c.enrollments.map(e => <div key={e.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{e.campaign}</span><Badge tone={(ENROLL_STATUS[e.status] || [])[1]}>{(ENROLL_STATUS[e.status] || [e.status])[0]}{e.status === 'active' ? `, шаг ${e.step + 1}` : ''}</Badge></div>)}</div>
            </div>
          )}
          <div>
            <div className="mb-2 text-[13px] font-medium text-ink-2">История писем</div>
            {!c.messages.length ? <div className="text-sm text-ink-3">Писем ещё не было</div> : (
              <div className="space-y-2">{c.messages.map(m => (
                <details key={m.id} className={cx('group rounded-lg border px-3 py-2 text-sm', m.direction === 'in' ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-line')}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                    <span className="min-w-0 truncate"><span className="text-ink-3">{m.direction === 'in' ? '← ' : '→ '}</span>{m.subject || '(без темы)'}</span>
                    <span className="shrink-0 text-xs text-ink-3 tabular">{fmt.dt(m.at)}</span>
                  </summary>
                  <div className="mt-2 text-xs text-ink-3">{m.direction === 'in' ? 'Ответ клиента' : `${m.from_addr || ''}${m.campaign ? ' · ' + m.campaign : ''}`}{m.status === 'bounced' && ' · не доставлено'}{m.error ? ` · ${m.error}` : ''}</div>
                  <div className="mt-1.5 whitespace-pre-wrap break-words text-ink-2">{(m.body_text || '').slice(0, 3000)}</div>
                </details>
              ))}</div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}

function AddContactModal({ open, onClose, lists, onDone }) {
  const [v, setV] = useState({ email: '', company: '', type: '', phone: '', lists: [] });
  useEffect(() => { if (open) setV({ email: '', company: '', type: '', phone: '', lists: [] }); }, [open]);
  const save = async () => {
    try { await post('/contacts', v); toast.success('Контакт добавлен'); onDone(); onClose(); } catch (e) { toast.error(e.message); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Новый контакт" footer={<><Button onClick={onClose}>Отмена</Button><Button variant="primary" onClick={save}>Добавить</Button></>}>
      <div className="space-y-4">
        <Field label="Email"><Input autoFocus type="email" value={v.email} onChange={e => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Компания"><Input value={v.company} onChange={e => setV({ ...v, company: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Тип бизнеса"><Input value={v.type} onChange={e => setV({ ...v, type: e.target.value })} /></Field>
          <Field label="Телефон"><Input value={v.phone} onChange={e => setV({ ...v, phone: e.target.value })} /></Field>
        </div>
        {lists.length > 0 && <Field label="Списки"><div className="flex flex-wrap gap-2">{lists.map(l => (
          <button key={l.id} type="button" onClick={() => setV({ ...v, lists: v.lists.includes(l.id) ? v.lists.filter(x => x !== l.id) : [...v.lists, l.id] })}
            className={cx('press rounded-lg border px-2.5 py-1 text-[13px]', v.lists.includes(l.id) ? 'border-accent bg-accent-soft' : 'border-line text-ink-2')}>{l.name}</button>
        ))}</div></Field>}
      </div>
    </Modal>
  );
}

export default function Contacts() {
  const [sp, setSp] = useSearchParams();
  const [filter, setFilter] = useState({ list: '', segment: '', status: '', sort: 'created' });
  const [q, setQ] = useState(''); const [qd, setQd] = useState('');
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [listEdit, setListEdit] = useState(undefined);
  const [segEdit, setSegEdit] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setQd(q); setPage(1); }, 250); return () => clearTimeout(t); }, [q]);
  const params = useMemo(() => new URLSearchParams({ ...filter, q: qd, page, per: 50 }).toString(), [filter, qd, page]);
  const { data, loading, reload } = useAsync(() => get(`/contacts?${params}`), [params]);
  const lists = useAsync(() => get('/lists'));
  const segs = useAsync(() => get('/segments'));
  const meta = useAsync(() => get('/contacts/fields'));
  useEffect(() => { setSel(new Set()); setAllMatching(false); }, [params]);
  const reloadAll = () => { reload(); lists.reload(); segs.reload(); };
  const openId = +sp.get('open') || null;
  const importOpen = sp.get('import') === '1';
  const setF = p => { setFilter(f => ({ ...f, ...p })); setPage(1); };

  const bulk = async (action, value) => {
    const body = allMatching ? { action, value, filter: { ...filter, q: qd } } : { action, value, ids: [...sel] };
    const r = await post('/contacts/bulk', body);
    toast.success(`Готово: ${fmt.n(r.count)}`); setSel(new Set()); setAllMatching(false); reloadAll();
  };
  const selCount = allMatching ? data?.total : sel.size;
  const pageIds = data?.items.map(i => i.id) || [];
  const allOnPage = pageIds.length > 0 && pageIds.every(i => sel.has(i));

  const SideItem = ({ active, onClick, color, label, count, onEdit }) => (
    <div className={cx('group flex items-center rounded-lg', active ? 'bg-accent-soft text-ink' : 'text-ink-2 hover:bg-panel-2')}>
      <button onClick={onClick} className="press flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[13px]">
        {color && <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />}<span className="truncate">{label}</span>
        <span className="ml-auto pl-2 text-xs text-ink-3 tabular">{count != null ? fmt.n(count) : ''}</span>
      </button>
      {onEdit && <button onClick={onEdit} className="mr-1 hidden rounded p-1 text-ink-3 hover:text-ink group-hover:block"><Pencil className="size-3" /></button>}
    </div>
  );

  return (
    <>
      <PageHeader title="Контакты" sub={data ? `${fmt.n(data.total)} в выборке` : ''} actions={<>
        <a href={`/api/contacts/export.csv?${new URLSearchParams({ ...filter, q: qd })}`}><Button icon={Download}>Выгрузить</Button></a>
        <Button icon={Upload} onClick={() => setSp({ import: '1' })}>Импорт</Button>
        <Button variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>Контакт</Button>
      </>} />
      <div className="grid gap-4 lg:grid-cols-[230px_1fr]">
        <div className="space-y-5">
          <div>
            <div className="mb-1 flex items-center justify-between px-2.5 text-xs font-medium tracking-wide text-ink-3 uppercase">Списки<button onClick={() => setListEdit(null)} className="press rounded p-0.5 hover:text-ink" title="Новый список"><Plus className="size-3.5" /></button></div>
            <SideItem active={!filter.list && !filter.segment} onClick={() => setF({ list: '', segment: '' })} label="Все контакты" />
            {lists.data?.map(l => <SideItem key={l.id} active={filter.list == l.id} onClick={() => setF({ list: l.id, segment: '' })} color={l.color} label={l.name} count={l.total} onEdit={() => setListEdit(l)} />)}
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between px-2.5 text-xs font-medium tracking-wide text-ink-3 uppercase">Сегменты<button onClick={() => setSegEdit({ name: '', rules: { match: 'all', conditions: [{ field: 'type', op: 'contains', value: '' }] } })} className="press rounded p-0.5 hover:text-ink" title="Новый сегмент"><Plus className="size-3.5" /></button></div>
            {!segs.data?.length && <p className="px-2.5 text-xs text-ink-3">Сегмент — это сохранённый фильтр: «салоны», «не отвечали 30 дней» и т.п.</p>}
            {segs.data?.map(s => <SideItem key={s.id} active={filter.segment == s.id} onClick={() => setF({ segment: s.id, list: '' })} label={s.name} count={s.count} onEdit={() => setSegEdit(s)} />)}
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1"><Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-ink-3" /><Input className="pl-9" placeholder="Компания, email, тип, адрес, тег" value={q} onChange={e => setQ(e.target.value)} /></div>
            <Select className="w-auto" value={filter.status} onChange={e => setF({ status: e.target.value })}><option value="">Любой статус</option>{Object.entries(CONTACT_STATUS).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</Select>
            <Select className="w-auto" value={filter.sort} onChange={e => setF({ sort: e.target.value })}><option value="created">Сначала новые</option><option value="company">По названию</option><option value="recent">Недавно писали</option><option value="replied">Недавно отвечали</option></Select>
          </div>

          {selCount > 0 && (
            <div className="bar-in mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2 text-sm">
              <span className="font-medium tabular">Выбрано: {fmt.n(selCount)}</span>
              {!allMatching && allOnPage && data.total > pageIds.length && <button className="text-accent hover:underline" onClick={() => setAllMatching(true)}>Выбрать все {fmt.n(data.total)}</button>}
              <span className="mx-1 h-4 w-px bg-line" />
              <Select className="h-8 w-auto text-[13px]" value="" onChange={e => e.target.value && bulk('addToList', e.target.value)}><option value="">В список…</option>{lists.data?.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
              {filter.list && <Button size="sm" onClick={() => bulk('removeFromList', filter.list)}>Убрать из списка</Button>}
              <Button size="sm" icon={Tag} onClick={() => { const t = prompt('Тег'); if (t) bulk('addTag', t.trim()); }}>Тег</Button>
              <Button size="sm" icon={Ban} onClick={() => bulk('setStatus', 'blocked')}>Не писать</Button>
              <Button size="sm" onClick={() => bulk('setStatus', 'active')}>Активировать</Button>
              <Button size="sm" variant="danger" icon={Trash2} onClick={() => setConfirmDel(true)}>Удалить</Button>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { setSel(new Set()); setAllMatching(false); }}>Снять</Button>
            </div>
          )}

          <Card className="overflow-hidden">
            {loading && !data ? <Loading /> : !data.items.length ? (
              <Empty seven="diagnosis" title={qd || filter.status ? 'Ничего не найдено' : 'Контактов пока нет'} text="Загрузите Excel или CSV со списком компаний." action={<Button variant="primary" icon={Upload} onClick={() => setSp({ import: '1' })}>Импортировать</Button>} />
            ) : (
              <>
                <div className="hidden grid-cols-[32px_1.4fr_1fr_130px_110px] gap-3 border-b border-line px-4 py-2.5 text-xs font-medium text-ink-3 md:grid">
                  <input type="checkbox" checked={allOnPage} onChange={e => { const s = new Set(sel); pageIds.forEach(i => e.target.checked ? s.add(i) : s.delete(i)); setSel(s); setAllMatching(false); }} className="accent-[var(--accent)]" />
                  <span>Компания</span><span>Тип</span><span>Статус</span><span className="text-right">Писали</span>
                </div>
                {data.items.map(c => (
                  <div key={c.id} onClick={() => setSp({ open: c.id })} className={cx('row-hover grid cursor-pointer grid-cols-[32px_1fr_auto] items-center gap-3 border-b border-line px-4 py-2.5 text-sm last:border-0 md:grid-cols-[32px_1.4fr_1fr_130px_110px]', sel.has(c.id) && 'bg-accent-soft/60')}>
                    <input type="checkbox" checked={allMatching || sel.has(c.id)} onClick={e => e.stopPropagation()} onChange={e => { const s = new Set(sel); e.target.checked ? s.add(c.id) : s.delete(c.id); setSel(s); setAllMatching(false); }} className="accent-[var(--accent)]" />
                    <div className="min-w-0"><div className="truncate font-medium">{c.company || '—'}</div><div className="truncate text-xs text-ink-3">{c.email}</div></div>
                    <div className="hidden truncate text-ink-2 md:block">{c.type || '—'}{c.tags.length > 0 && <span className="ml-2 text-xs text-violet-500">#{c.tags.slice(0, 2).join(' #')}</span>}</div>
                    <div><Badge tone={CONTACT_STATUS[c.status]?.[1]}>{CONTACT_STATUS[c.status]?.[0] || c.status}</Badge></div>
                    <div className="hidden text-right text-xs text-ink-3 tabular md:block">{c.replied_at ? <span className="text-emerald-600">ответил</span> : fmt.date(c.last_contacted_at)}</div>
                  </div>
                ))}
              </>
            )}
          </Card>
          {data && data.total > 50 && (
            <div className="mt-3 flex items-center justify-between text-sm text-ink-2">
              <span className="tabular">{(page - 1) * 50 + 1}–{Math.min(page * 50, data.total)} из {fmt.n(data.total)}</span>
              <div className="flex gap-2"><Button size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Назад</Button><Button size="sm" disabled={page * 50 >= data.total} onClick={() => setPage(p => p + 1)}>Дальше</Button></div>
            </div>
          )}
        </div>
      </div>

      <ContactDrawer id={openId} onClose={() => setSp({})} onChanged={reload} />
      <ImportModal open={importOpen} onClose={() => setSp({})} lists={lists.data || []} onDone={reloadAll} />
      <AddContactModal open={addOpen} onClose={() => setAddOpen(false)} lists={lists.data || []} onDone={reloadAll} />
      <ListEditor list={listEdit} onClose={() => setListEdit(undefined)} onSaved={reloadAll} onDeleted={() => { setF({ list: '' }); reloadAll(); }} />
      {segEdit && meta.data && <SegmentModal seg={segEdit} meta={meta.data} lists={lists.data || []} onClose={() => setSegEdit(null)} onSaved={reloadAll} />}
      <Confirm open={confirmDel} onClose={() => setConfirmDel(false)} danger title={`Удалить ${fmt.n(selCount)} контактов?`} text="Контакты и их история писем будут удалены без возможности восстановления. Если нужно просто не писать им, выберите «Не писать»." confirmText="Удалить" onConfirm={() => bulk('delete')} />
    </>
  );
}

function ListEditor({ list, onClose, onSaved, onDeleted }) {
  const [v, setV] = useState(null);
  useEffect(() => { setV(list === undefined ? null : list || { name: '', description: '', color: COLORS[0] }); }, [list]);
  if (!v) return null;
  const save = async () => {
    if (!v.name.trim()) return toast.error('Введите название');
    if (v.id) await put(`/lists/${v.id}`, v); else await post('/lists', v);
    toast.success('Сохранено'); onSaved(); onClose();
  };
  return (
    <Modal open onClose={onClose} title={v.id ? 'Список' : 'Новый список'}
      footer={<>{v.id && <Button variant="danger" className="mr-auto" icon={Trash2} onClick={async () => { await del(`/lists/${v.id}`); toast.success('Список удалён, контакты остались'); onDeleted(); onClose(); }}>Удалить</Button>}<Button onClick={onClose}>Отмена</Button><Button variant="primary" onClick={save}>Сохранить</Button></>}>
      <div className="space-y-4">
        <Field label="Название"><Input autoFocus value={v.name} onChange={e => setV({ ...v, name: e.target.value })} placeholder="Например, Салоны Ленинского района" /></Field>
        <Field label="Описание"><Input value={v.description || ''} onChange={e => setV({ ...v, description: e.target.value })} /></Field>
        <Field label="Цвет"><div className="flex gap-2">{COLORS.map(c => <button key={c} type="button" onClick={() => setV({ ...v, color: c })} className={cx('press size-7 rounded-full ring-offset-2 ring-offset-panel', v.color === c && 'ring-2 ring-ink')} style={{ background: c }} />)}</div></Field>
      </div>
    </Modal>
  );
}
