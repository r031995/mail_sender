import { Info } from 'lucide-react';
import { fmt } from '../lib/api';

// Объясняет, почему часть аудитории не попадёт в кампанию
export default function AudienceNote({ b, skipDays, inCampaign }) {
  if (!b || !b.total) return null;
  const rows = [
    [b.already, inCampaign ? 'уже в этой кампании (получили письма или в очереди)' : null, inCampaign ? 'Чтобы написать им снова — кнопка «Отправить повторно».' : null],
    [b.recent, `получали письмо за последние ${skipDays} дн.`, 'Поставьте 0 в поле «Не писать тем, кому уже писали…», если нужно написать им снова.'],
    [b.busy, 'сейчас в другой активной кампании', 'Им напишет та кампания. Поставьте её на паузу или завершите, чтобы писать отсюда.'],
    [b.unsubscribed, 'отписались или отказались', 'Им писать нельзя. Если это ваш тестовый адрес — откройте контакт и верните статус «Активен».'],
    [b.bounced, 'адрес не существует', 'Письма на него возвращаются.'],
    [b.blocked, 'помечены «Не писать»', 'Статус можно сменить в карточке контакта.'],
  ].filter(([n, label]) => n > 0 && label);
  if (!rows.length) return null;
  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-[13px]">
      <div className="mb-1.5 flex items-center gap-1.5 font-medium text-ink"><Info className="size-4 text-amber-500" />Из {fmt.n(b.total)} в аудитории {b.willAdd ? `будут добавлены ${fmt.n(b.willAdd)}` : 'никто не будет добавлен'}. Не попадут:</div>
      <ul className="space-y-1.5">
        {rows.map(([n, label, hint]) => <li key={label}><b className="tabular">{fmt.n(n)}</b> — {label}{hint && <div className="text-xs text-ink-3">{hint}</div>}</li>)}
      </ul>
    </div>
  );
}
