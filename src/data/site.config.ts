/**
 * 站点配置。
 * siteUrl 留空时不会输出 canonical / OG / sitemap，避免写入虚假域名。
 */
export const siteConfig = {
  name: '梦杭家族',
  latinName: 'MENG HANG · CLAN ARCHIVE',
  tagline: '记录并肩，见证荣誉',
  description:
    '梦杭家族荣誉年鉴：按期归档的周排名、月排名、活跃奖励、副组长任职与道具卡升级数据。',
  sourceFile: 'Clan.xlsx',
  siteUrl: 'https://hang-xm.github.io',
};

export interface NavItem {
  href: string;
  label: string;
  en: string;
}

export const navItems: NavItem[] = [
  { href: '/', label: '首页', en: 'Index' },
  { href: '/rankings', label: '排名', en: 'Rankings' },
  { href: '/rewards', label: '活跃奖励', en: 'Rewards' },
  { href: '/leaders', label: '副组长', en: 'Deputies' },
  { href: '/cards', label: '卡牌升级', en: 'Cards' },
];