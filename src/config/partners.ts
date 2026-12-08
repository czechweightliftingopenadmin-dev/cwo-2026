/**
 * Partneři ve stejném pořadí jako na plachtě; v tomto pořadí jsou v mřížce i v pásu.
 * Loga leží v public/partners/, oříznutá a zmenšená na výšku 240 px; width a height jsou
 * jejich rozměry v pixelech. Bez `url` se logo ukáže, ale nebude odkazem.
 */
export interface Partner {
  id: string
  name: string
  width: number
  height: number
  url?: string
}

export const partners: Partner[] = [
  { id: 'eleiko', name: 'ELEIKO', width: 960, height: 176, url: 'https://eleiko.com' },
  { id: 'xxlabs', name: 'XXLabs', width: 778, height: 240, url: 'https://www.xxlabs.cz' },
  {
    id: 'xxtreme',
    name: 'XXtreme',
    width: 679,
    height: 240,
    url: 'https://www.xxlabs.cz',
  },
  {
    id: '4fitness',
    name: '4FITNESS',
    width: 884,
    height: 240,
    url: 'https://www.4fitness.cz',
  },
  {
    id: 'caus',
    name: 'Česká asociace univerzitního sportu',
    width: 752,
    height: 240,
    url: 'https://www.caus.cz',
  },
  {
    id: 'starez',
    name: 'STAREZ-SPORT',
    width: 960,
    height: 144,
    url: 'https://www.starez.cz',
  },
  {
    id: 'munisport',
    name: 'MUNI SPORT – Fakulta sportovních studií MU',
    width: 455,
    height: 240,
    url: 'https://www.fsps.muni.cz',
  },
  {
    id: 'nsa',
    name: 'Národní sportovní agentura',
    width: 673,
    height: 240,
    url: 'https://agenturasport.cz',
  },
  {
    id: 'msmt',
    name: 'Ministerstvo školství, mládeže a tělovýchovy',
    width: 505,
    height: 240,
    url: 'https://msmt.gov.cz',
  },
  {
    id: 'csv',
    name: 'Český svaz vzpírání',
    width: 205,
    height: 240,
    url: 'https://www.vzpirani.cz',
  },
  { id: 'walzym', name: 'Walzym', width: 260, height: 240, url: 'https://wald-biotech.eu' },
  {
    id: 'gingershot',
    name: 'GINGERSHOT.cz',
    width: 343,
    height: 240,
    url: 'https://gingershot.cz',
  },
  {
    id: 'jan-kyzlink',
    name: 'Jan Kyzlink – holič',
    width: 451,
    height: 240,
    url: 'https://jankyzlinkholic.com',
  },
  { id: 'domax', name: 'DOMAX Brno', width: 960, height: 237 },
  {
    id: 'ms',
    name: 'MUNI SPORT univerzitní sportovní klub',
    width: 238,
    height: 240,
    url: 'https://munisport.cz',
  },
  {
    id: 'tomalcher',
    name: 'TOMalcher – Foto, Design, Video',
    width: 737,
    height: 191,
    url: 'https://tomasmalcher.cz',
  },
  {
    id: 'habanske-sklepy',
    name: 'Habánské sklepy',
    width: 197,
    height: 240,
    url: 'https://www.habanskesklepy.cz',
  },
]

export const partnerLogo = (partner: Partner) => `/partners/${partner.id}.webp`

/** Logo area in px², so a wide and a tall logo look about equally heavy. */
const logoArea = 120 * 46

/** Display size: the same visual weight whatever the aspect ratio. Tall logos stop at the
 *  square's side, so they don't tower over the others. */
export function logoSize(partner: Partner) {
  const aspect = partner.width / partner.height
  const height = Math.round(Math.min(Math.sqrt(logoArea / aspect), Math.sqrt(logoArea)))
  return { width: Math.round(height * aspect), height }
}
