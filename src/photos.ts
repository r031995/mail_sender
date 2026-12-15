// Stand-in photographs from the Hallmark library (Wikimedia Commons). Each sits in a data-slot;
// the owner's own photo replaces it via window.hallmarkSlots({ name: '/photos/file.jpg' }) or by editing this file.
export type Photo = {
  slot: string; alt: string; dataAlt: string; src: string; srcset: string; width: number; height: number;
  position?: string; author: string; license: string; page: string;
};

const thumb = (path: string, file: string) =>
  [960, 1280, 1920].map((w) => `https://upload.wikimedia.org/wikipedia/commons/thumb/${path}/${w}px-${file} ${w}w`).join(', ');

export const photos: Record<string, Photo> = {
  switches: {
    slot: 'network', alt: 'Сетевые кабели, подключённые к портам коммутатора',
    dataAlt: 'Ваш офис: коммутационный шкаф, кассовое место или камеры на объекте',
    src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e5/Network_switches.jpg/1920px-Network_switches.jpg',
    srcset: thumb('e/e5/Network_switches.jpg', 'Network_switches.jpg'), width: 3008, height: 2000, position: '50% 50%',
    author: 'ShakataGaNai', license: 'CC BY-SA 3.0', page: 'https://commons.wikimedia.org/wiki/File:Network_switches.jpg',
  },
  laptop: {
    slot: 'office', alt: 'Край ноутбука с портами на деревянном столе',
    dataAlt: 'Рабочее место клиента или выезд в офис: ноутбук, касса, МФУ',
    src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/25/Acer_Swift_3_rear-right_edge.jpg/1920px-Acer_Swift_3_rear-right_edge.jpg',
    srcset: thumb('2/25/Acer_Swift_3_rear-right_edge.jpg', 'Acer_Swift_3_rear-right_edge.jpg'), width: 3825, height: 2550, position: '60% 50%',
    author: 'Bobulous', license: 'CC BY-SA 4.0', page: 'https://commons.wikimedia.org/wiki/File:Acer_Swift_3_rear-right_edge.jpg',
  },
  racks: {
    slot: 'homelab', alt: 'Серверные стойки с индикаторами состояния',
    dataAlt: 'Ваша домашняя лаборатория: два сервера Proxmox',
    src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f0/NOIRLab_HQ_Server_Racks_%286V6A0395-CC%29.jpg/1920px-NOIRLab_HQ_Server_Racks_%286V6A0395-CC%29.jpg',
    srcset: thumb('f/f0/NOIRLab_HQ_Server_Racks_%286V6A0395-CC%29.jpg', 'NOIRLab_HQ_Server_Racks_%286V6A0395-CC%29.jpg'), width: 5167, height: 3445, position: '50% 50%',
    author: 'NOIRLab/NSF/AURA/T. Slovinský', license: 'CC BY 4.0', page: 'https://commons.wikimedia.org/wiki/File:NOIRLab_HQ_Server_Racks_(6V6A0395-CC).jpg',
  },
};
