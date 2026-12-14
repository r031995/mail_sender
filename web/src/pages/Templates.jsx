import { Link, useNavigate } from 'react-router-dom';
import { Plus, FileText, Copy, Trash2, LayoutTemplate, AlignLeft } from 'lucide-react';
import { toast } from 'sonner';
import { get, post, del, fmt } from '../lib/api';
import { Card, Button, Badge, Loading, Empty, PageHeader, useAsync } from '../components/ui';

export default function Templates() {
  const nav = useNavigate();
  const { data, loading, reload } = useAsync(() => get('/templates'));
  if (loading) return <Loading />;
  return (
    <>
      <PageHeader title="Письма" sub="Шаблоны писем для кампаний: простые текстовые и красиво свёрстанные"
        actions={<>
          <Button icon={AlignLeft} onClick={() => nav('/templates/new?format=plain')}>Простое письмо</Button>
          <Button variant="primary" icon={LayoutTemplate} onClick={() => nav('/templates/new?format=html')}>Письмо с дизайном</Button>
        </>} />
      {!data.length ? <Card><Empty icon={FileText} title="Писем пока нет" action={<Link to="/templates/new"><Button variant="primary" icon={Plus}>Создать</Button></Link>} /></Card> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.map(t => (
            <Card key={t.id} className="row-hover group flex cursor-pointer flex-col p-4" onClick={() => nav(`/templates/${t.id}`)}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{t.name}</div>
                  <div className="mt-0.5 truncate text-xs text-ink-3">{(t.subjects || '').split('\n')[0] || 'Без темы'}</div>
                </div>
                <Badge tone={t.format === 'html' ? 'violet' : 'gray'}>{t.format === 'html' ? 'Дизайн' : 'Текст'}</Badge>
              </div>
              <p className="mt-3 line-clamp-3 flex-1 text-[13px] leading-relaxed text-ink-2">
                {t.format === 'html' ? t.blocks.filter(b => b.text).map(b => b.text).join(' ').slice(0, 220) || 'Письмо из блоков' : (t.body_text || '').slice(0, 220)}
              </p>
              <div className="mt-3 flex items-center justify-between text-xs text-ink-3">
                <span>{t.used ? `в ${t.used} кампан.` : 'не используется'} · {fmt.date(t.updated_at)}</span>
                <div className="flex gap-1 opacity-100 transition-opacity duration-150 md:opacity-0 md:group-hover:opacity-100" onClick={e => e.stopPropagation()}>
                  <Button size="icon" variant="ghost" icon={Copy} title="Дублировать" onClick={async () => { const r = await post(`/templates/${t.id}/duplicate`); toast.success('Копия создана'); nav(`/templates/${r.id}`); }} />
                  <Button size="icon" variant="ghost" icon={Trash2} title="Удалить" onClick={async () => { try { await del(`/templates/${t.id}`); toast.success('Удалено'); reload(); } catch (e) { toast.error(e.message); } }} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
