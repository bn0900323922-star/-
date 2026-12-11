import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CornerUpLeft,
  CornerUpRight,
  CreditCard,
  MapPin,
  MessageSquare,
  Minus,
  Navigation,
  PackageCheck,
  Phone,
  PhoneCall,
  Plus,
  ReceiptText,
  Send,
  ShoppingBag,
  Utensils,
  X,
} from 'lucide-react';
import { ShopAddress, TakeoutDeliveryOrder, UserLocationSnapshot } from '../../types';
import { PhoneStatusBar } from '../PhoneStatusBar';
import { playPaymentSuccessChime, playReceiptSignBeep } from '../../utils/sound';

interface TakeoutAppProps {
  timeText: string;
  recipientDefaultName: string;
  addresses: ShopAddress[];
  gpsLocation?: UserLocationSnapshot;
  walletBalance: number;
  takeoutOrders: TakeoutDeliveryOrder[];
  onUpdateTakeoutOrders: (updater: (prev: TakeoutDeliveryOrder[]) => TakeoutDeliveryOrder[]) => void;
  onDeductWallet: (amount: number, title: string, subtitle: string) => void;
  onBack: () => void;
}

interface MenuFoodItem {
  id: string;
  title: string;
  shopName: string;
  category: string;
  price: number;
  deliveryFee: number;
  prepHint: string;
  photo: string;
}

interface AddonItem {
  id: string;
  title: string;
  shopName: string;
  price: number;
  photo: string;
}

interface DishCustomOption {
  id: string;
  category: string;
  label: string;
  deltaPrice: number;
}

const SPICE_LEVELS = ['不要辣', '小辣', '中辣', '特辣'] as const;
type SpiceLevel = (typeof SPICE_LEVELS)[number];

function analyzeDishCustomizationOptions(foodTitle: string): DishCustomOption[] {
  const t = foodTitle.trim();
  if (/牛肉面|牛腩面|牛杂|捞面|拉面|汤面|面条|米线|米粉|河粉|粉丝|意面/.test(t)) {
    const hasBeef = /牛/.test(t);
    return [
      { id: 'opt_meat_more', category: '主食与加肉', label: hasBeef ? '牛肉加量' : '浇头加量', deltaPrice: 8 },
      { id: 'opt_meat_less', category: '主食与加肉', label: hasBeef ? '牛肉少一点' : '肉少一点', deltaPrice: 0 },
      { id: 'opt_noodle_more', category: '主食与加肉', label: '面条加量', deltaPrice: 4 },
      { id: 'opt_egg', category: '主食与加肉', label: '加溏心卤蛋', deltaPrice: 3 },
      { id: 'opt_soup_more', category: '汤汁与调味', label: '高汤多一点', deltaPrice: 0 },
      { id: 'opt_soup_less', category: '汤汁与调味', label: '汤少一点', deltaPrice: 0 },
      { id: 'opt_no_scallion', category: '忌口偏好', label: '不要葱花', deltaPrice: 0 },
      { id: 'opt_no_carrot', category: '忌口偏好', label: '不要胡萝卜', deltaPrice: 0 },
      { id: 'opt_no_coriander', category: '忌口偏好', label: '不要香菜', deltaPrice: 0 },
    ];
  }
  if (/猪排|蛋包|盖饭|拌饭|炒饭|便当|烤肉饭|定食|焗饭|秋刀鱼|饭/.test(t)) {
    return [
      { id: 'opt_main_more', category: '主食与配肉', label: '主肉加量', deltaPrice: 9 },
      { id: 'opt_main_less', category: '主食与配肉', label: '肉少一点', deltaPrice: 0 },
      { id: 'opt_rice_more', category: '主食与配肉', label: '米饭加量', deltaPrice: 2 },
      { id: 'opt_rice_less', category: '主食与配肉', label: '少饭', deltaPrice: 0 },
      { id: 'opt_egg', category: '主食与配肉', label: '加滑蛋/太阳蛋', deltaPrice: 3 },
      { id: 'opt_sauce_more', category: '酱汁与风味', label: '酱汁多一点', deltaPrice: 0 },
      { id: 'opt_less_oil', category: '酱汁与风味', label: '少油清淡', deltaPrice: 0 },
      { id: 'opt_no_scallion', category: '忌口偏好', label: '不要葱花', deltaPrice: 0 },
      { id: 'opt_no_carrot', category: '忌口偏好', label: '不要胡萝卜', deltaPrice: 0 },
    ];
  }
  if (/关东煮|麻辣烫|砂锅|米糕|火锅|冒菜|寿喜锅|虾饺|烧卖|叉烧|章鱼|烤|串|寿司/.test(t)) {
    return [
      { id: 'opt_beef_roll', category: '加料加菜', label: '加份肥牛卷', deltaPrice: 9 },
      { id: 'opt_balls', category: '加料加菜', label: '加手打牛丸', deltaPrice: 6 },
      { id: 'opt_radish', category: '加料加菜', label: '加煮白萝卜/时蔬', deltaPrice: 3 },
      { id: 'opt_soup_more', category: '汤底与蘸料', label: '汤底/蘸酱加倍', deltaPrice: 0 },
      { id: 'opt_soup_less', category: '汤底与蘸料', label: '汤少一点', deltaPrice: 0 },
      { id: 'opt_no_kelp', category: '忌口偏好', label: '不要海带/木鱼花', deltaPrice: 0 },
      { id: 'opt_no_scallion', category: '忌口偏好', label: '不要葱花', deltaPrice: 0 },
      { id: 'opt_no_coriander', category: '忌口偏好', label: '不要香菜', deltaPrice: 0 },
    ];
  }
  if (/苏打|拿铁|咖啡|奶茶|果茶|鲜饮|冷萃|抹茶|茶/.test(t)) {
    return [
      { id: 'opt_hot', category: '温度与冰度', label: '改做热饮', deltaPrice: 0 },
      { id: 'opt_less_ice', category: '温度与冰度', label: '少冰', deltaPrice: 0 },
      { id: 'opt_no_ice', category: '温度与冰度', label: '去冰', deltaPrice: 0 },
      { id: 'opt_half_sugar', category: '甜度选择', label: '五分半糖', deltaPrice: 0 },
      { id: 'opt_less_sugar', category: '甜度选择', label: '三分微糖', deltaPrice: 0 },
      { id: 'opt_no_sugar', category: '甜度选择', label: '不另外加糖', deltaPrice: 0 },
      { id: 'opt_boba', category: '加料升级', label: '加脆波波/珍珠', deltaPrice: 3 },
      { id: 'opt_cream_top', category: '加料升级', label: '加厚芝士奶盖', deltaPrice: 4 },
      { id: 'opt_shot', category: '加料升级', label: '浓缩风味加浓', deltaPrice: 4 },
    ];
  }
  if (/蛋糕|千层|甜品|烘焙|吐司|布丁|面包|蛋糕卷|冰粉|果切|果杯|沙拉/.test(t)) {
    return [
      { id: 'opt_cut', category: '规格与分切', label: '帮忙分切小块', deltaPrice: 0 },
      { id: 'opt_cutlery', category: '规格与分切', label: '多配一套叉勺', deltaPrice: 0 },
      { id: 'opt_cream_more', category: '风味与加料', label: '动物奶油加份', deltaPrice: 4 },
      { id: 'opt_nuts', category: '风味与加料', label: '加烤榛果碎', deltaPrice: 3 },
      { id: 'opt_less_sweet', category: '风味与加料', label: '少糖微甜款', deltaPrice: 0 },
      { id: 'opt_no_fruit', category: '装饰忌口', label: '不要果干/糖粉装饰', deltaPrice: 0 },
    ];
  }
  return [
    { id: 'opt_portion_more', category: '份量调整', label: '主料加量', deltaPrice: 7 },
    { id: 'opt_portion_less', category: '份量调整', label: '主料少一点', deltaPrice: 0 },
    { id: 'opt_soup_less', category: '口味调味', label: '汤汁少一点', deltaPrice: 0 },
    { id: 'opt_no_scallion', category: '忌口偏好', label: '不要葱花', deltaPrice: 0 },
    { id: 'opt_no_carrot', category: '忌口偏好', label: '不要胡萝卜', deltaPrice: 0 },
    { id: 'opt_no_coriander', category: '忌口偏好', label: '不要香菜', deltaPrice: 0 },
  ];
}

function inferPhotoForCustomFood(foodTitle: string): string {
  const t = foodTitle.trim();
  if (/面|粉|米线|牛肉/.test(t)) return '/src/assets/images/casual_beef_noodles_1796890478235.jpg';
  if (/冒菜|麻辣|红油|火锅/.test(t)) return '/src/assets/images/food_maocai_bowl_1796897866837.jpg';
  if (/拌饭|韩式|石锅/.test(t)) return '/src/assets/images/food_korean_bibimbap_1796897868722.jpg';
  if (/虾饺|烧卖|早茶|叉烧|点心/.test(t)) return '/src/assets/images/food_cantonese_dimsum_1796897867995.jpg';
  if (/章鱼|烤串|居酒屋|秋刀鱼/.test(t)) return '/src/assets/images/food_takoyaki_skewers_1796897868335.jpg';
  if (/抹茶|奶茶|拿铁|饮/.test(t) && /抹|绿茶/.test(t)) return '/src/assets/images/casual_matcha_latte_1796890477441.jpg';
  if (/咖啡|拿铁/.test(t)) return '/assets/shop/shop_coldbrew_coffee.jpg';
  if (/桃|苏打|茶|果茶/.test(t)) return '/assets/shop/shop_peach_soda.jpg';
  if (/蛋糕|甜/.test(t)) return '/assets/shop/shop_matcha_cake.jpg';
  if (/关东煮|锅|丸/.test(t)) return '/assets/shop/shop_oden_bowl.jpg';
  if (/猪排|照烧/.test(t)) return '/assets/shop/shop_teriyaki_bento.jpg';
  return '/assets/shop/shop_omurice_bento.jpg';
}

interface DiscountTier {
  threshold: number;
  cut: number;
}

const SHOP_DISCOUNT_RULES: Record<string, DiscountTier[] | null> = {
  '南街老坛牛肉面': [
    { threshold: 28, cut: 3 },
    { threshold: 50, cut: 7 },
  ],
  '南街洋食屋': [
    { threshold: 35, cut: 4 },
    { threshold: 65, cut: 9 },
  ],
  'LUNA 小馆': [
    { threshold: 45, cut: 6 },
    { threshold: 80, cut: 12 },
  ],
  '鹿角甜饮店': null, // 无满减优惠
  '火町深夜食堂': [
    { threshold: 30, cut: 4 },
    { threshold: 58, cut: 8 },
  ],
  '森畔烘焙工坊': [{ threshold: 40, cut: 5 }],
  '白昼咖啡厅': null, // 无满减优惠
  '蜀香麻辣冒菜铺': [
    { threshold: 32, cut: 5 },
    { threshold: 55, cut: 10 },
    { threshold: 88, cut: 18 },
  ],
  '釜山石锅拌饭屋': [
    { threshold: 36, cut: 4 },
    { threshold: 62, cut: 8 },
  ],
  '荔枝湾早茶点心坊': null, // 无满减优惠
  '夜市炭烤居酒屋': null, // 无满减优惠
};

function getShopDiscountSummaryBadge(shopName: string): string | null {
  const tiers = SHOP_DISCOUNT_RULES[shopName];
  if (!tiers || tiers.length === 0) return null;
  return tiers.map((t) => `满${t.threshold}减${t.cut}`).join(' · ');
}

function computeThresholdDiscount(
  shopName: string,
  goodsSubtotal: number
): {
  hasPromo: boolean;
  discount: number;
  tierLabel: string;
  nextHint: string;
} {
  const tiers = SHOP_DISCOUNT_RULES[shopName];
  if (!tiers || tiers.length === 0) {
    return {
      hasPromo: false,
      discount: 0,
      tierLabel: '本店暂未参与满减活动',
      nextHint: '支持单点直配',
    };
  }
  const sorted = [...tiers].sort((a, b) => a.threshold - b.threshold);
  let matched: DiscountTier | null = null;
  let nextTier: DiscountTier | null = null;
  for (const tier of sorted) {
    if (goodsSubtotal >= tier.threshold) {
      matched = tier;
    } else if (!nextTier) {
      nextTier = tier;
    }
  }
  if (!matched) {
    const first = sorted[0];
    const gap = Number(Math.max(0.1, first.threshold - goodsSubtotal).toFixed(2));
    return {
      hasPromo: true,
      discount: 0,
      tierLabel: `暂未达店内满减门槛（满 ¥${first.threshold} 减 ¥${first.cut}）`,
      nextHint: `再加购 ¥${gap} 减 ¥${first.cut}`,
    };
  }
  if (!nextTier) {
    return {
      hasPromo: true,
      discount: matched.cut,
      tierLabel: `已享满 ¥${matched.threshold} 减 ¥${matched.cut}`,
      nextHint: '已达本店最高优惠档位',
    };
  }
  const gap = Number(Math.max(0.1, nextTier.threshold - goodsSubtotal).toFixed(2));
  return {
    hasPromo: true,
    discount: matched.cut,
    tierLabel: `已享满 ¥${matched.threshold} 减 ¥${matched.cut}`,
    nextHint: `再加购 ¥${gap} 可享满 ¥${nextTier.threshold} 减 ¥${nextTier.cut}`,
  };
}

const TAKEOUT_MENU: MenuFoodItem[] = [
  // 1. 南街老坛牛肉面（4款）
  {
    id: 'tk_beef_1',
    title: '红烧慢炖牛肉面',
    shopName: '南街老坛牛肉面',
    category: '招牌面食',
    price: 34,
    deliveryFee: 3,
    prepHint: '大块牛腩慢熬浓汤 · 手工筋道宽面',
    photo: '/src/assets/images/casual_beef_noodles_1796890478235.jpg',
  },
  {
    id: 'tk_beef_2',
    title: '清汤牛骨萝卜细面',
    shopName: '南街老坛牛肉面',
    category: '招牌面食',
    price: 29,
    deliveryFee: 3,
    prepHint: '熬足六小时清冽牛骨原汤配白萝卜片',
    photo: '/assets/shop/shop_oden_bowl.jpg',
  },
  {
    id: 'tk_beef_3',
    title: '秘制红油牛杂干拌面',
    shopName: '南街老坛牛肉面',
    category: '招牌面食',
    price: 36,
    deliveryFee: 3,
    prepHint: '卤牛肚牛腩浇热辣芝麻酱拌面',
    photo: '/src/assets/images/food_maocai_bowl_1796897866837.jpg',
  },
  {
    id: 'tk_beef_4',
    title: '双拼牛筋腩卤汁盖饭',
    shopName: '南街老坛牛肉面',
    category: '招牌面食',
    price: 38,
    deliveryFee: 3,
    prepHint: '软糯牛筋配浓郁老卤汁拌东北米饭',
    photo: '/assets/shop/shop_teriyaki_bento.jpg',
  },

  // 2. 南街洋食屋（4款）
  {
    id: 'tk_yoshoku_1',
    title: '厚切滑蛋照烧猪排饭',
    shopName: '南街洋食屋',
    category: '暖胃主食',
    price: 38,
    deliveryFee: 3,
    prepHint: '现炸猪排配半熟滑蛋与照烧汁',
    photo: '/assets/shop/shop_teriyaki_bento.jpg',
  },
  {
    id: 'tk_yoshoku_2',
    title: '日式黑椒汉堡排定食',
    shopName: '南街洋食屋',
    category: '暖胃主食',
    price: 44,
    deliveryFee: 3,
    prepHint: '多汁手工牛肉汉堡排配土豆泥与味增汤',
    photo: '/src/assets/images/shop_photo_japanese_bento_1796448516208.jpg',
  },
  {
    id: 'tk_yoshoku_3',
    title: '厚蛋茄汁芝士猪排盖饭',
    shopName: '南街洋食屋',
    category: '暖胃主食',
    price: 40,
    deliveryFee: 3,
    prepHint: '外酥里嫩脆猪排浇微酸开胃红酱',
    photo: '/assets/shop/shop_omurice_bento.jpg',
  },
  {
    id: 'tk_yoshoku_4',
    title: '炸虾玉子烧和风双拼便当',
    shopName: '南街洋食屋',
    category: '暖胃主食',
    price: 42,
    deliveryFee: 3,
    prepHint: '天妇罗酥炸大虾配现卷厚蛋烧',
    photo: '/src/assets/images/shop_grid_convenience_food_1796621339925.jpg',
  },

  // 3. LUNA 小馆（4款）
  {
    id: 'tk_luna_1',
    title: '松软茄汁滑蛋蛋包饭',
    shopName: 'LUNA 小馆',
    category: '西式简餐',
    price: 42,
    deliveryFee: 3,
    prepHint: '黄油炒饭裹嫩滑欧姆蛋',
    photo: '/assets/shop/shop_omurice_bento.jpg',
  },
  {
    id: 'tk_luna_2',
    title: '黑松露培根奶油意面',
    shopName: 'LUNA 小馆',
    category: '西式简餐',
    price: 46,
    deliveryFee: 3,
    prepHint: '现熬淡奶油酱包裹弹牙意面与焦香烟熏培根',
    photo: '/src/assets/images/casual_beef_noodles_1796890478235.jpg',
  },
  {
    id: 'tk_luna_3',
    title: '慢炖番茄牛肉芝士焗饭',
    shopName: 'LUNA 小馆',
    category: '西式简餐',
    price: 48,
    deliveryFee: 3,
    prepHint: '拉丝马苏里拉烤出焦香微酥表层',
    photo: '/src/assets/images/food_korean_bibimbap_1796897868722.jpg',
  },
  {
    id: 'tk_luna_4',
    title: '海盐焦糖千层甜品拼盘',
    shopName: 'LUNA 小馆',
    category: '西式简餐',
    price: 32,
    deliveryFee: 3,
    prepHint: '餐后甜口小蛋糕配冻奶油',
    photo: '/src/assets/images/shop_caramel_crepe_cake_1796701219011.jpg',
  },

  // 4. 鹿角甜饮店（无满减，4款）
  {
    id: 'tk_deer_1',
    title: '白桃气泡苏打鲜饮',
    shopName: '鹿角甜饮店',
    category: '奶茶甜饮',
    price: 19,
    deliveryFee: 2,
    prepHint: '绵密气泡水融合新鲜水蜜桃果肉泥',
    photo: '/assets/shop/shop_peach_soda.jpg',
  },
  {
    id: 'tk_deer_2',
    title: '宇治抹茶燕麦厚乳拿铁',
    shopName: '鹿角甜饮店',
    category: '奶茶甜饮',
    price: 22,
    deliveryFee: 2,
    prepHint: '现点石磨抹茶搭谷物燕麦奶',
    photo: '/src/assets/images/casual_matcha_latte_1796890477441.jpg',
  },
  {
    id: 'tk_deer_3',
    title: '青梅冷泡乌龙冰果茶',
    shopName: '鹿角甜饮店',
    category: '奶茶甜饮',
    price: 20,
    deliveryFee: 2,
    prepHint: '冷泡鸭屎香茶底配脆梅果露，清爽解腻',
    photo: '/assets/shop/shop_plum_wine.jpg',
  },
  {
    id: 'tk_deer_4',
    title: '黑糖啵啵红茶鲜奶茶',
    shopName: '鹿角甜饮店',
    category: '奶茶甜饮',
    price: 21,
    deliveryFee: 2,
    prepHint: '现熬焦香黑糖珍珠配鲜奶锡兰茶',
    photo: '/src/assets/images/shop_photo_drinks_1796444923584.jpg',
  },

  // 5. 火町深夜食堂（4款）
  {
    id: 'tk_himachi_1',
    title: '暖心萝卜丸子关东煮',
    shopName: '火町深夜食堂',
    category: '热汤小锅',
    price: 34,
    deliveryFee: 3,
    prepHint: '昆布高汤现煮 · 附黄芥末酱',
    photo: '/assets/shop/shop_oden_bowl.jpg',
  },
  {
    id: 'tk_himachi_2',
    title: '日式肥牛滑蛋寿喜锅便当',
    shopName: '火町深夜食堂',
    category: '热汤小锅',
    price: 44,
    deliveryFee: 3,
    prepHint: '甜咸寿喜酱汤涮雪花肥牛与金针菇魔芋丝',
    photo: '/src/assets/images/food_maocai_bowl_1796897866837.jpg',
  },
  {
    id: 'tk_himachi_3',
    title: '照烧鸡腿厚蛋烧双拼饭',
    shopName: '火町深夜食堂',
    category: '热汤小锅',
    price: 36,
    deliveryFee: 3,
    prepHint: '夜宵现烤流油照烧鸡腿配香甜玉子烧',
    photo: '/assets/shop/shop_teriyaki_bento.jpg',
  },
  {
    id: 'tk_himachi_4',
    title: '和风脆炸虾天妇罗定食',
    shopName: '火町深夜食堂',
    category: '热汤小锅',
    price: 42,
    deliveryFee: 3,
    prepHint: '附萝卜泥天妇罗蘸汁与小碗紫菜汤',
    photo: '/src/assets/images/shop_photo_japanese_bento_1796448516208.jpg',
  },

  // 6. 森畔烘焙工坊（4款）
  {
    id: 'tk_forest_1',
    title: '宇治抹茶千层奶油蛋糕',
    shopName: '森畔烘焙工坊',
    category: '烘焙甜点',
    price: 32,
    deliveryFee: 3,
    prepHint: '动物奶油现切 · 配冰袋保鲜',
    photo: '/assets/shop/shop_matcha_cake.jpg',
  },
  {
    id: 'tk_forest_2',
    title: '海盐焦糖千层方盒蛋糕',
    shopName: '森畔烘焙工坊',
    category: '烘焙甜点',
    price: 34,
    deliveryFee: 3,
    prepHint: '微咸焦糖流心与千层蛋皮层层交叠',
    photo: '/src/assets/images/shop_caramel_crepe_cake_1796701219011.jpg',
  },
  {
    id: 'tk_forest_3',
    title: '草莓蕾丝奶油切片戚风',
    shopName: '森畔烘焙工坊',
    category: '烘焙甜点',
    price: 44,
    deliveryFee: 3,
    prepHint: '新鲜红颜草莓夹心配轻盈动物奶霜',
    photo: '/src/assets/images/icon_photo_cake_lace_1796446275423.jpg',
  },
  {
    id: 'tk_forest_4',
    title: '伯爵茶鲜果下午茶小甜点',
    shopName: '森畔烘焙工坊',
    category: '烘焙甜点',
    price: 29,
    deliveryFee: 3,
    prepHint: '淡淡伯爵茶香戚风卷搭当季切块水果',
    photo: '/src/assets/images/emptybox_checkin_cake_1796631041428.jpg',
  },

  // 7. 白昼咖啡厅（无满减，4款）
  {
    id: 'tk_daylight_1',
    title: '海盐冰萃拿铁咖啡',
    shopName: '白昼咖啡厅',
    category: '现磨咖啡',
    price: 24,
    deliveryFee: 2,
    prepHint: '深烘阿拉比卡豆 · 丝滑鲜奶融合',
    photo: '/assets/shop/shop_coldbrew_coffee.jpg',
  },
  {
    id: 'tk_daylight_2',
    title: '五十铃抹茶燕麦冰拿铁',
    shopName: '白昼咖啡厅',
    category: '现磨咖啡',
    price: 27,
    deliveryFee: 2,
    prepHint: '浓郁抹茶微苦回甘，冰饮提神又清爽',
    photo: '/src/assets/images/casual_matcha_latte_1796890477441.jpg',
  },
  {
    id: 'tk_daylight_3',
    title: '手冲挂耳热美式与白瓷杯套餐',
    shopName: '白昼咖啡厅',
    category: '现磨咖啡',
    price: 31,
    deliveryFee: 2,
    prepHint: '耶加雪菲花果香手冲现磨热饮，附曲奇饼干',
    photo: '/src/assets/images/icon_still_porcelain_cup_1796446951279.jpg',
  },
  {
    id: 'tk_daylight_4',
    title: '白桃冰美式气泡咖啡',
    shopName: '白昼咖啡厅',
    category: '现磨咖啡',
    price: 26,
    deliveryFee: 2,
    prepHint: '双重意式浓缩倒入蜜桃气泡苏打',
    photo: '/assets/shop/shop_peach_soda.jpg',
  },

  // 8. 蜀香麻辣冒菜铺（4款）
  {
    id: 'tk_shuxiang_1',
    title: '川味红油肥牛毛肚冒菜锅',
    shopName: '蜀香麻辣冒菜铺',
    category: '麻辣风味',
    price: 38,
    deliveryFee: 3,
    prepHint: '牛油骨汤现煮，内含脆毛肚、肥牛卷、藕片与宽粉',
    photo: '/src/assets/images/food_maocai_bowl_1796897866837.jpg',
  },
  {
    id: 'tk_shuxiang_2',
    title: '浓郁番茄牛骨汤响铃冒菜',
    shopName: '蜀香麻辣冒菜铺',
    category: '麻辣风味',
    price: 34,
    deliveryFee: 3,
    prepHint: '酸甜鲜香番茄汤底不辣也很过瘾',
    photo: '/assets/shop/shop_oden_bowl.jpg',
  },
  {
    id: 'tk_shuxiang_3',
    title: '香辣牛筋牛杂麻辣粉条煲',
    shopName: '蜀香麻辣冒菜铺',
    category: '麻辣风味',
    price: 36,
    deliveryFee: 3,
    prepHint: '红薯水晶粉吸饱麻辣鲜汤，淋上花生碎超香',
    photo: '/src/assets/images/casual_beef_noodles_1796890478235.jpg',
  },
  {
    id: 'tk_shuxiang_4',
    title: '成都辣卤鸭货拼盒配冰粉',
    shopName: '蜀香麻辣冒菜铺',
    category: '麻辣风味',
    price: 32,
    deliveryFee: 3,
    prepHint: '秘制十三香卤鸭脖锁骨拼一碗冰爽解辣甜品',
    photo: '/src/assets/images/shop_photo_snacks_1796444923403.jpg',
  },

  // 9. 釜山石锅拌饭屋（4款）
  {
    id: 'tk_busan_1',
    title: '招牌韩式烤牛肉石锅拌饭',
    shopName: '釜山石锅拌饭屋',
    category: '韩式料理',
    price: 36,
    deliveryFee: 3,
    prepHint: '秘制韩式甜辣酱配溏心煎蛋与五彩时蔬',
    photo: '/src/assets/images/food_korean_bibimbap_1796897868722.jpg',
  },
  {
    id: 'tk_busan_2',
    title: '泡菜五花肉芝士铁板拌饭',
    shopName: '釜山石锅拌饭屋',
    category: '韩式料理',
    price: 39,
    deliveryFee: 3,
    prepHint: '炒香酸脆辣白菜配焦香五花肉与海苔碎',
    photo: '/assets/shop/shop_teriyaki_bento.jpg',
  },
  {
    id: 'tk_busan_3',
    title: '火鸡风味滑蛋炸鸡盖饭',
    shopName: '釜山石锅拌饭屋',
    category: '韩式料理',
    price: 38,
    deliveryFee: 3,
    prepHint: '酥脆无骨炸鸡裹韩式甜辣酱配松软炒蛋',
    photo: '/assets/shop/shop_omurice_bento.jpg',
  },
  {
    id: 'tk_busan_4',
    title: '釜山冰镇解腻鲜切果碗',
    shopName: '釜山石锅拌饭屋',
    category: '韩式料理',
    price: 18,
    deliveryFee: 2,
    prepHint: '吃完热辣石锅来一碗冰脆红富士草莓拼盘',
    photo: '/assets/shop/shop_fruit_cup.jpg',
  },

  // 10. 荔枝湾早茶点心坊（无满减，4款）
  {
    id: 'tk_dimsum_1',
    title: '广式水晶鲜虾饺烧卖双拼',
    shopName: '荔枝湾早茶点心坊',
    category: '广式点心',
    price: 40,
    deliveryFee: 3,
    prepHint: '整只弹牙大虾仁包裹薄脆澄面皮，搭蟹籽烧卖',
    photo: '/src/assets/images/food_cantonese_dimsum_1796897867995.jpg',
  },
  {
    id: 'tk_dimsum_2',
    title: '港式蜜汁叉烧包与流沙包笼',
    shopName: '荔枝湾早茶点心坊',
    category: '广式点心',
    price: 28,
    deliveryFee: 3,
    prepHint: '现蒸松软爆汁叉烧包搭配咸蛋黄流沙包',
    photo: '/src/assets/images/shop_grid_convenience_food_1796621339925.jpg',
  },
  {
    id: 'tk_dimsum_3',
    title: '广式柱侯牛腩捞面',
    shopName: '荔枝湾早茶点心坊',
    category: '广式点心',
    price: 36,
    deliveryFee: 3,
    prepHint: '弹牙细竹升面配酥烂大块柱侯炖牛腩与青菜',
    photo: '/src/assets/images/casual_beef_noodles_1796890478235.jpg',
  },
  {
    id: 'tk_dimsum_4',
    title: '老广陈皮冰茶配现切鲜果',
    shopName: '荔枝湾早茶点心坊',
    category: '广式点心',
    price: 22,
    deliveryFee: 2,
    prepHint: '清爽解腻现萃茶饮搭切块红苹果与草莓',
    photo: '/src/assets/images/emptybox_checkin_tea_1796631040677.jpg',
  },

  // 11. 夜市炭烤居酒屋（无满减，4款）
  {
    id: 'tk_izakaya_1',
    title: '木鱼花爆浆章鱼小丸子拼盒',
    shopName: '夜市炭烤居酒屋',
    category: '炭烤夜宵',
    price: 30,
    deliveryFee: 3,
    prepHint: '大块真章鱼足粒配照烧酱与沙拉酱',
    photo: '/src/assets/images/food_takoyaki_skewers_1796897868335.jpg',
  },
  {
    id: 'tk_izakaya_2',
    title: '明炉炭烤鸡肉大葱串 6串组',
    shopName: '夜市炭烤居酒屋',
    category: '炭烤夜宵',
    price: 42,
    deliveryFee: 3,
    prepHint: '炭火炙烤鲜嫩鸡腿肉串配七味粉海盐',
    photo: '/assets/shop/shop_teriyaki_bento.jpg',
  },
  {
    id: 'tk_izakaya_3',
    title: '居酒屋高汤萝卜丸子关东煮',
    shopName: '夜市炭烤居酒屋',
    category: '炭烤夜宵',
    price: 32,
    deliveryFee: 3,
    prepHint: '熬夜配啤酒暖胃昆布汤锅，入味鱼饼魔芋丝',
    photo: '/assets/shop/shop_oden_bowl.jpg',
  },
  {
    id: 'tk_izakaya_4',
    title: '冰镇琥珀精酿配炭烤拼盘',
    shopName: '夜市炭烤居酒屋',
    category: '炭烤夜宵',
    price: 48,
    deliveryFee: 3,
    prepHint: '冰镇拉格果香麦芽搭夜市小食拼盘',
    photo: '/assets/shop/shop_amber_beer.jpg',
  },
];

const TAKEOUT_SHOPS = Array.from(new Set(TAKEOUT_MENU.map((m) => m.shopName)));

// 严格按所属店铺隔离的加购商品（每家店只出现自己店内的配菜/饮品/加购，绝不串店）
const ADDON_CATALOG: AddonItem[] = [
  // 南街老坛牛肉面
  { id: 'ad_beef_egg', title: '卤香溏心蛋（2枚）', shopName: '南街老坛牛肉面', price: 6, photo: '/assets/shop/shop_oden_bowl.jpg' },
  { id: 'ad_beef_meat', title: '单独加一份炖牛腩肉', shopName: '南街老坛牛肉面', price: 14, photo: '/src/assets/images/casual_beef_noodles_1796890478235.jpg' },
  { id: 'ad_beef_tea', title: '冰镇解腻乌龙茶包饮', shopName: '南街老坛牛肉面', price: 7, photo: '/assets/shop/shop_peach_soda.jpg' },
  // 南街洋食屋
  { id: 'ad_yoshoku_soup', title: '现煮豆腐海带味增汤', shopName: '南街洋食屋', price: 6, photo: '/assets/shop/shop_oden_bowl.jpg' },
  { id: 'ad_yoshoku_cutlet', title: '单加脆炸猪排块', shopName: '南街洋食屋', price: 15, photo: '/assets/shop/shop_teriyaki_bento.jpg' },
  { id: 'ad_yoshoku_soda', title: '白桃苏打冰饮', shopName: '南街洋食屋', price: 9, photo: '/assets/shop/shop_peach_soda.jpg' },
  // LUNA 小馆
  { id: 'ad_luna_cake', title: '迷你海盐焦糖小切块', shopName: 'LUNA 小馆', price: 14, photo: '/src/assets/images/shop_caramel_crepe_cake_1796701219011.jpg' },
  { id: 'ad_luna_coffee', title: '冰摇生椰冷萃小杯', shopName: 'LUNA 小馆', price: 13, photo: '/assets/shop/shop_coldbrew_coffee.jpg' },
  { id: 'ad_luna_fruit', title: '西餐鲜切水果杯', shopName: 'LUNA 小馆', price: 11, photo: '/assets/shop/shop_fruit_cup.jpg' },
  // 鹿角甜饮店
  { id: 'ad_deer_cup', title: '限定双杯加厚保温提袋', shopName: '鹿角甜饮店', price: 4, photo: '/assets/shop/shop_canvas_tote.jpg' },
  { id: 'ad_deer_cake', title: '茶饮搭档抹茶曲奇切块', shopName: '鹿角甜饮店', price: 12, photo: '/assets/shop/shop_matcha_cake.jpg' },
  { id: 'ad_deer_fruit', title: '鲜切水蜜桃草莓果丁杯', shopName: '鹿角甜饮店', price: 10, photo: '/assets/shop/shop_fruit_cup.jpg' },
  // 火町深夜食堂
  { id: 'ad_himachi_radish', title: '单加慢炖昆布萝卜块', shopName: '火町深夜食堂', price: 5, photo: '/assets/shop/shop_oden_bowl.jpg' },
  { id: 'ad_himachi_skewers', title: '章鱼烧3颗加份装', shopName: '火町深夜食堂', price: 12, photo: '/src/assets/images/food_takoyaki_skewers_1796897868335.jpg' },
  { id: 'ad_himachi_plum', title: '冰镇青梅佐餐果饮', shopName: '火町深夜食堂', price: 11, photo: '/assets/shop/shop_plum_wine.jpg' },
  // 森畔烘焙工坊
  { id: 'ad_forest_matcha', title: '单加抹茶千层小切块', shopName: '森畔烘焙工坊', price: 16, photo: '/assets/shop/shop_matcha_cake.jpg' },
  { id: 'ad_forest_caramel', title: '海盐焦糖切片配叉', shopName: '森畔烘焙工坊', price: 15, photo: '/src/assets/images/shop_caramel_crepe_cake_1796701219011.jpg' },
  { id: 'ad_forest_tea', title: '搭配解腻手泡伯爵红茶', shopName: '森畔烘焙工坊', price: 9, photo: '/src/assets/images/emptybox_checkin_tea_1796631040677.jpg' },
  // 白昼咖啡厅
  { id: 'ad_daylight_coffee', title: '加购冰萃黑咖分享杯', shopName: '白昼咖啡厅', price: 12, photo: '/assets/shop/shop_coldbrew_coffee.jpg' },
  { id: 'ad_daylight_matcha', title: '迷你冰抹茶燕麦拿铁', shopName: '白昼咖啡厅', price: 14, photo: '/src/assets/images/casual_matcha_latte_1796890477441.jpg' },
  { id: 'ad_daylight_cake', title: '早咖搭档抹茶小点心', shopName: '白昼咖啡厅', price: 13, photo: '/assets/shop/shop_matcha_cake.jpg' },
  // 蜀香麻辣冒菜铺
  { id: 'ad_shu_snacks', title: '单加麻辣鸭胗卤味拼盒', shopName: '蜀香麻辣冒菜铺', price: 14, photo: '/src/assets/images/shop_photo_snacks_1796444923403.jpg' },
  { id: 'ad_shu_fruit', title: '解辣冰镇鲜切红果杯', shopName: '蜀香麻辣冒菜铺', price: 9, photo: '/assets/shop/shop_fruit_cup.jpg' },
  { id: 'ad_shu_soda', title: '冰爽乌龙白桃解辣气泡饮', shopName: '蜀香麻辣冒菜铺', price: 8, photo: '/assets/shop/shop_peach_soda.jpg' },
  // 釜山石锅拌饭屋
  { id: 'ad_busan_snacks', title: '韩式辣酱脆年糕条加份', shopName: '釜山石锅拌饭屋', price: 12, photo: '/src/assets/images/shop_photo_snacks_1796444923403.jpg' },
  { id: 'ad_busan_soup', title: '石锅配餐海带暖汤碗', shopName: '釜山石锅拌饭屋', price: 6, photo: '/assets/shop/shop_oden_bowl.jpg' },
  { id: 'ad_busan_soda', title: '白桃鲜果汁苏打', shopName: '釜山石锅拌饭屋', price: 9, photo: '/assets/shop/shop_peach_soda.jpg' },
  // 荔枝湾早茶点心坊
  { id: 'ad_dimsum_tea', title: '现泡陈皮普洱解腻茶', shopName: '荔枝湾早茶点心坊', price: 8, photo: '/src/assets/images/emptybox_checkin_tea_1796631040677.jpg' },
  { id: 'ad_dimsum_bun', title: '单笼加点流沙叉烧2枚', shopName: '荔枝湾早茶点心坊', price: 14, photo: '/src/assets/images/food_cantonese_dimsum_1796897867995.jpg' },
  { id: 'ad_dimsum_fruit', title: '早茶鲜切苹果草莓盒', shopName: '荔枝湾早茶点心坊', price: 9, photo: '/src/assets/shop/shop_fruit_cup.jpg' },
  // 夜市炭烤居酒屋
  { id: 'ad_iza_beer', title: '冰镇精酿拉格啤酒（单瓶）', shopName: '夜市炭烤居酒屋', price: 14, photo: '/assets/shop/shop_amber_beer.jpg' },
  { id: 'ad_iza_plum', title: '冰镇青梅苏打调饮', shopName: '夜市炭烤居酒屋', price: 12, photo: '/assets/shop/shop_plum_wine.jpg' },
  { id: 'ad_iza_tako', title: '加购4颗爆浆章鱼小丸子', shopName: '夜市炭烤居酒屋', price: 13, photo: '/src/assets/images/food_takoyaki_skewers_1796897868335.jpg' },
];

const RIDER_POOL = [
  { name: '林家豪', phone: '136-8419-2074', rating: '4.9分 · 专送蓝骑士' },
  { name: '陈志远', phone: '139-5204-8831', rating: '4.8分 · 准时达骑士' },
  { name: '周宇航', phone: '137-9120-6645', rating: '5.0分 · 城市专送员' },
  { name: '许哲铭', phone: '135-6632-4918', rating: '4.9分 · 夜间专送员' },
  { name: '沈泊言', phone: '138-4012-7763', rating: '4.9分 · 急速专送员' },
  { name: '顾知行', phone: '133-9821-5402', rating: '5.0分 · 金牌专送员' },
];

interface RoutePoint {
  x: number;
  y: number;
  turnType: 'start' | 'straight' | 'right' | 'left' | 'arrive';
  instruction: string;
}

const ROUTE_TEMPLATES: RoutePoint[][] = [
  [
    { x: 26, y: 122, turnType: 'start', instruction: '骑手已从商家取餐 · 沿林荫西路向北直行' },
    { x: 26, y: 88, turnType: 'right', instruction: '前方十字路口 右转 进入樱花大道直行' },
    { x: 110, y: 88, turnType: 'left', instruction: '在樱花广场路口 左转 沿学府北街直行' },
    { x: 110, y: 48, turnType: 'right', instruction: '经天桥路口 右转 进入南风街直行' },
    { x: 196, y: 48, turnType: 'left', instruction: '前方路口 左转 靠近半山林荫道' },
    { x: 196, y: 30, turnType: 'right', instruction: '右转 进入林荫道支路直行' },
    { x: 238, y: 30, turnType: 'arrive', instruction: '已抵达收餐点附近 · 正在交接餐品' },
  ],
  [
    { x: 24, y: 28, turnType: 'start', instruction: '骑手已取餐出发 · 沿北门大街向东直行' },
    { x: 96, y: 28, turnType: 'right', instruction: '前方路口 右转 沿银杏中路直行' },
    { x: 96, y: 98, turnType: 'left', instruction: '过人行横道后 左转 进入长街直行' },
    { x: 176, y: 98, turnType: 'left', instruction: '在中心环岛 左转 沿明月街直行' },
    { x: 176, y: 54, turnType: 'right', instruction: '前方路口 右转 拐入半山林荫道' },
    { x: 236, y: 54, turnType: 'arrive', instruction: '骑手已到达门口收餐点' },
  ],
  [
    { x: 42, y: 124, turnType: 'start', instruction: '商家打包完成交接 · 沿梧桐南街向东直行' },
    { x: 146, y: 124, turnType: 'left', instruction: '十字路口 左转 驶入东湖路北行' },
    { x: 146, y: 66, turnType: 'left', instruction: '湖滨花坛旁 左转 走青石路直行' },
    { x: 74, y: 66, turnType: 'right', instruction: '过小桥后 右转 沿着林荫支路向北' },
    { x: 74, y: 26, turnType: 'right', instruction: '前方路口 右转 沿半山林荫道直行' },
    { x: 236, y: 26, turnType: 'arrive', instruction: '已到达目标门牌号旁' },
  ],
  [
    { x: 18, y: 66, turnType: 'start', instruction: '骑手从出餐口出发 · 沿静谧西街直行' },
    { x: 72, y: 66, turnType: 'left', instruction: '街角咖啡店旁 左转 北上至星砂路' },
    { x: 72, y: 22, turnType: 'right', instruction: '星砂路口 右转 一直向东直行' },
    { x: 158, y: 22, turnType: 'right', instruction: '邮局路口 右转 进入花苑街' },
    { x: 158, y: 82, turnType: 'left', instruction: '南侧路口 左转 后一路直行' },
    { x: 222, y: 82, turnType: 'left', instruction: '左转 进入半山林荫道收餐段' },
    { x: 222, y: 42, turnType: 'arrive', instruction: '已抵达收餐点附近' },
  ],
  [
    { x: 110, y: 126, turnType: 'start', instruction: '骑手已取好保温餐箱 · 沿南巷向北直行' },
    { x: 110, y: 74, turnType: 'right', instruction: '公园东门 右转 沿春风道行驶' },
    { x: 204, y: 74, turnType: 'left', instruction: '路口红绿灯 左转 向北行驶' },
    { x: 204, y: 36, turnType: 'right', instruction: '前方岔口 右转 驶入林荫道主路' },
    { x: 240, y: 36, turnType: 'arrive', instruction: '已停靠在收餐门牌位置' },
  ],
];

/**
 * Strip all parenthetical notes and truncate cleanly at "号" (no parentheses or extra unit text).
 */
export function cleanTakeoutAddress(raw: string): string {
  const withoutParens = String(raw || '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[·•]/g, ' ')
    .replace(/\s+/g, '')
    .trim();
  if (!withoutParens) return '半山林荫道19号';
  const haoIdx = withoutParens.indexOf('号');
  if (haoIdx !== -1) {
    return withoutParens.slice(0, haoIdx + 1);
  }
  return withoutParens;
}

function computePointAlongPolyline(
  points: RoutePoint[],
  progress: number
): { x: number; y: number; angleDeg: number; activeStepIdx: number } {
  if (points.length < 2) {
    return { x: points[0]?.x || 0, y: points[0]?.y || 0, angleDeg: 0, activeStepIdx: 0 };
  }
  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const len = Math.hypot(dx, dy);
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen <= 0) {
    return { x: points[0].x, y: points[0].y, angleDeg: 0, activeStepIdx: 0 };
  }
  const clamped = Math.max(0, Math.min(1, progress));
  let targetDist = clamped * totalLen;
  for (let i = 0; i < segLens.length; i++) {
    const segLen = segLens[i];
    if (targetDist <= segLen || i === segLens.length - 1) {
      const ratio = segLen > 0 ? Math.min(1, Math.max(0, targetDist / segLen)) : 0;
      const a = points[i];
      const b = points[i + 1];
      const x = a.x + (b.x - a.x) * ratio;
      const y = a.y + (b.y - a.y) * ratio;
      const angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      return {
        x,
        y,
        angleDeg,
        activeStepIdx: ratio > 0.72 && i + 1 < points.length ? i + 1 : i,
      };
    }
    targetDist -= segLen;
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y, angleDeg: 0, activeStepIdx: points.length - 1 };
}

/** High-contrast, complete & sharp Light-Gray Electronic Receipt Barcode SVG */
const TakeoutReceiptBarcode: React.FC<{ code: string }> = ({ code }) => {
  const seedStr = code || 'TK-884129-703';
  const bars = useMemo(() => {
    const list: Array<{ x: number; w: number; h: number }> = [];
    // Standard quiet zone on left (x = 14) to right (246) inside 260px viewBox
    let cursor = 14;
    // Left guard bars
    list.push({ x: cursor, w: 2.2, h: 42 });
    cursor += 4.2;
    list.push({ x: cursor, w: 2.2, h: 42 });
    cursor += 5.0;

    for (let i = 0; i < 42; i++) {
      const ch = seedStr.charCodeAt(i % seedStr.length);
      const pattern = (ch * (i + 3)) % 4;
      const width = pattern === 0 ? 3.2 : pattern === 1 ? 2.2 : pattern === 2 ? 1.6 : 2.6;
      const gap = ((ch + i) % 3 === 0 ? 2.4 : 1.7);
      if (cursor + width > 236) break;
      list.push({
        x: cursor,
        w: width,
        h: i === 20 || i === 21 ? 42 : 36,
      });
      cursor += width + gap;
    }

    // Right guard bars
    list.push({ x: 240, w: 2.2, h: 42 });
    list.push({ x: 244.4, w: 2.2, h: 42 });
    return list;
  }, [seedStr]);

  return (
    <div className="pt-3 border-t border-dashed border-zinc-300 flex flex-col items-center">
      <div className="w-full rounded-xl bg-white border border-zinc-300/90 px-2.5 py-2 flex flex-col items-center">
        <svg viewBox="0 0 260 48" className="w-full h-12 block" shapeRendering="crispEdges">
          <rect width="260" height="48" fill="#FFFFFF" />
          {bars.map((b, idx) => (
            <rect
              key={idx}
              x={b.x}
              y={3}
              width={b.w}
              height={b.h}
              fill="#18181B"
            />
          ))}
        </svg>
        <div className="text-[11px] font-mono font-bold tracking-[0.24em] text-zinc-800 mt-1 tabular-nums">
          {seedStr}
        </div>
      </div>
    </div>
  );
};

/** Light-Gray Takeout Electronic Receipt Card with Sign-off Beep ("滴滴") */
const LightGrayElectronicReceipt: React.FC<{
  order: TakeoutDeliveryOrder;
  onSignReceipt?: (orderId: string) => void;
}> = ({ order, onSignReceipt }) => {
  const deliveryFee = typeof order.deliveryFee === 'number' ? order.deliveryFee : 3;
  const addonsTotal = (order.addons || []).reduce((acc, a) => acc + a.price * a.qty, 0);
  const discountAmount = typeof order.discountAmount === 'number' ? order.discountAmount : 0;
  const foodPrice = Math.max(
    0,
    Number((order.price + discountAmount - deliveryFee - addonsTotal).toFixed(2))
  );
  const receiptCode = order.receiptNo || `TK-${order.id.slice(-8).toUpperCase()}`;
  const cleanAddr = cleanTakeoutAddress(order.addressLabel);
  const isSigned = Boolean(order.signedAt);

  return (
    <div className="rounded-[22px] bg-[#ECEEEF] border border-zinc-300 text-zinc-800 shadow-xs overflow-hidden">
      {/* Light-Gray Ticket Header (No "参考电子收据" text) */}
      <div className="px-4 py-3 bg-[#E1E4E8] border-b border-dashed border-zinc-300 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#D3D7DD] text-zinc-700 flex items-center justify-center shrink-0">
            <ReceiptText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[12px] font-extrabold text-zinc-800 tracking-wide truncate">
              外卖电子收据
            </div>
            <div className="text-[9.5px] font-mono text-zinc-500 uppercase tracking-wider">
              TAKEOUT E-RECEIPT
            </div>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold shrink-0 border ${
            isSigned
              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
              : 'bg-[#F4F5F7] border-zinc-300 text-zinc-600'
          }`}
        >
          {isSigned ? '已签收 ✓' : '待签收'}
        </span>
      </div>

      {/* Receipt Body */}
      <div className="px-4 py-3 bg-[#F3F4F6] space-y-2.5 text-[11px]">
        <div className="flex items-center justify-between text-zinc-500">
          <span>商户餐厅</span>
          <span className="font-bold text-zinc-800">{order.shopName}</span>
        </div>
        <div className="flex items-center justify-between text-zinc-500">
          <span>收餐人</span>
          <span className="font-semibold text-zinc-700">{order.recipientName}</span>
        </div>
        <div className="flex items-start justify-between gap-3 text-zinc-500">
          <span className="shrink-0">送餐地址</span>
          <span className="font-semibold text-zinc-800 text-right leading-snug">{cleanAddr}</span>
        </div>
        <div className="flex items-center justify-between text-zinc-500">
          <span>专送骑手</span>
          <span className="font-semibold text-zinc-700">
            {order.riderName || '林家豪'}（{order.riderPhone || '136-8419-2074'}）
          </span>
        </div>

        <div className="pt-2 border-t border-dashed border-zinc-300 space-y-1.5">
          <div className="flex items-center justify-between font-bold text-zinc-900">
            <span className="truncate pr-2">{order.foodTitle} × 1</span>
            <span className="tabular-nums shrink-0">¥{foodPrice.toFixed(2)}</span>
          </div>
          {(order.spiceLevel || (order.dishCustomizations && order.dishCustomizations.length > 0)) && (
            <div className="text-[10.5px] text-zinc-600 bg-zinc-200/70 rounded-lg px-2 py-1">
              口味配菜：
              {[order.spiceLevel, ...(order.dishCustomizations || [])]
                .filter(Boolean)
                .join(' / ')}
            </div>
          )}
          {order.foodNote && (
            <div className="text-[10.5px] text-zinc-600 bg-zinc-200/70 rounded-lg px-2 py-1">
              食物备注：{order.foodNote}
            </div>
          )}
          {(order.addons || []).map((ad) => (
            <div key={ad.id} className="flex items-center justify-between text-zinc-600">
              <span className="truncate pr-2">
                加购 · {ad.title} × {ad.qty}
              </span>
              <span className="tabular-nums shrink-0">¥{(ad.price * ad.qty).toFixed(2)}</span>
            </div>
          ))}
          {order.riderNote && (
            <div className="text-[10.5px] text-zinc-600 bg-zinc-200/70 rounded-lg px-2 py-1">
              骑手备注：{order.riderNote}
            </div>
          )}
          <div className="flex items-center justify-between text-zinc-500">
            <span>城市专送费 & 保温包装</span>
            <span className="tabular-nums">¥{deliveryFee.toFixed(2)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex items-center justify-between text-emerald-700 font-bold">
              <span>满额立减优惠</span>
              <span className="tabular-nums">-¥{discountAmount.toFixed(2)}</span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-zinc-300/80 flex items-center justify-between">
          <span className="text-[11.5px] font-extrabold text-zinc-700">实付总额</span>
          <span className="text-base font-black text-zinc-900 tabular-nums">
            ¥{order.price.toFixed(2)}
          </span>
        </div>

        <div className="flex items-center justify-between text-[10px] text-zinc-400">
          <span>下单时间</span>
          <span className="tabular-nums">
            {new Date(order.createdAt).toLocaleString('zh-CN', {
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </span>
        </div>

        <TakeoutReceiptBarcode code={receiptCode} />

        {!isSigned && onSignReceipt && (
          <button
            type="button"
            onClick={() => onSignReceipt(order.id)}
            className="w-full h-10 mt-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-transform"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>签收电子收据</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface DraftOrderContext {
  foodTitle: string;
  shopName: string;
  foodPrice: number;
  deliveryFee: number;
  photo: string;
}

export const TakeoutApp: React.FC<TakeoutAppProps> = ({
  timeText,
  recipientDefaultName,
  addresses,
  gpsLocation,
  walletBalance,
  takeoutOrders,
  onUpdateTakeoutOrders,
  onDeductWallet,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<'order' | 'track' | 'receipts'>(() =>
    takeoutOrders.some((o) => o.stage !== 'completed') ? 'track' : 'order'
  );
  const [selectedAddressId, setSelectedAddressId] = useState<string>(() => {
    const def = addresses.find((a) => a.isDefault) || addresses[0];
    return def?.id || '';
  });
  const [selectedShopFilter, setSelectedShopFilter] = useState<string>('全部店铺');
  const [customFoodName, setCustomFoodName] = useState('');
  const [customShopName, setCustomShopName] = useState('南街老坛牛肉面');
  const [customFoodPrice, setCustomFoodPrice] = useState('32');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [toast, setToast] = useState('');
  const [activeChatOrderId, setActiveChatOrderId] = useState<string | null>(null);
  const [riderChatDraft, setRiderChatDraft] = useState('');
  const [activeReceiptOrderId, setActiveReceiptOrderId] = useState<string | null>(null);
  const [arrivalPopupOrderId, setArrivalPopupOrderId] = useState<string | null>(null);
  const [simulatedCallInfo, setSimulatedCallInfo] = useState<{
    riderName: string;
    riderPhone: string;
    note: string;
  } | null>(null);

  // Multi-step Checkout State (Point food -> Customize & Add-ons + Spice + Food Note -> Rider Note & Address -> NFC Card Swipe -> Complete)
  const [draftOrder, setDraftOrder] = useState<DraftOrderContext | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<'addons' | 'rider_note' | 'payment'>('addons');
  const [selectedDishOptions, setSelectedDishOptions] = useState<string[]>([]);
  const [spiceLevel, setSpiceLevel] = useState<SpiceLevel>('不要辣');
  const [foodNoteDraft, setFoodNoteDraft] = useState('');
  const [riderNoteDraft, setRiderNoteDraft] = useState('');
  const [addonQtyMap, setAddonQtyMap] = useState<Record<string, number>>({});
  const [editableAddress, setEditableAddress] = useState(() => {
    const def = addresses.find((a) => a.isDefault) || addresses[0];
    return def ? cleanTakeoutAddress(`${def.districtName} ${def.streetDetail}`) : '半山林荫道19号';
  });
  const [cardSwipePhase, setCardSwipePhase] = useState<'idle' | 'waiting' | 'success'>('idle');

  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const tid = window.setTimeout(() => setToast(''), 2400);
    return () => window.clearTimeout(tid);
  }, [toast]);

  const activeAddress = useMemo(() => {
    return (
      addresses.find((a) => a.id === selectedAddressId) ||
      addresses.find((a) => a.isDefault) ||
      addresses[0]
    );
  }, [addresses, selectedAddressId]);

  const deliveryAddressLabel = useMemo(() => {
    if (activeAddress) {
      return cleanTakeoutAddress(`${activeAddress.districtName} ${activeAddress.streetDetail}`);
    }
    if (gpsLocation?.addressLabel) {
      return cleanTakeoutAddress(gpsLocation.addressLabel);
    }
    return '半山林荫道19号';
  }, [activeAddress, gpsLocation]);

  const deliveryRecipient = activeAddress?.recipient || recipientDefaultName || '我';

  const hasOngoing = takeoutOrders.some((o) => o.stage !== 'completed');
  useEffect(() => {
    if (!hasOngoing) return;
    const tid = window.setInterval(() => {
      setNowTick(Date.now());
    }, 200);
    return () => window.clearInterval(tid);
  }, [hasOngoing]);

  // Automatic stage state machine:
  // assigning_rider (42s: first merchant prep/pack -> then rider assigned) -> delivering (30s) -> completed + auto arrival popup
  useEffect(() => {
    if (!hasOngoing) return;
    const now = nowTick;
    let needsUpdate = false;
    let newlyArrivedId: string | null = null;

    const nextOrders = takeoutOrders.map((tk) => {
      const assignMs = tk.assignDurationMs || 42000;
      const deliveryMs = tk.deliveryDurationMs || 30000;

      if (tk.stage === 'assigning_rider' && now - tk.createdAt >= assignMs) {
        needsUpdate = true;
        return {
          ...tk,
          stage: 'delivering' as const,
          assignedAt: tk.assignedAt || now,
          riderMessages: [
            ...(tk.riderMessages || []),
            {
              id: `rm_${now}_pickup`,
              sender: 'rider' as const,
              text: `你好，我是骑手${tk.riderName || '林家豪'}，商家已制作打包完毕并交接给我了，正沿街区路线赶往「${cleanTakeoutAddress(tk.addressLabel)}」！`,
              at: now,
            },
          ],
        };
      }

      if (tk.stage === 'delivering' && tk.assignedAt && now - tk.assignedAt >= deliveryMs) {
        needsUpdate = true;
        newlyArrivedId = tk.id;
        return {
          ...tk,
          stage: 'completed' as const,
          completedAt: now,
          arrivalPopupShown: true,
          riderMessages: [
            ...(tk.riderMessages || []),
            {
              id: `rm_${now}_arrive`,
              sender: 'rider' as const,
              text: `您的外卖已送达「${cleanTakeoutAddress(tk.addressLabel)}」，请在弹出收据上点击签收哦～`,
              at: now,
            },
          ],
        };
      }

      if (tk.stage === 'arrived_pause') {
        needsUpdate = true;
        newlyArrivedId = tk.id;
        return {
          ...tk,
          stage: 'completed' as const,
          completedAt: now,
          arrivalPopupShown: true,
        };
      }

      return tk;
    });

    if (needsUpdate) {
      onUpdateTakeoutOrders(() => nextOrders);
      if (newlyArrivedId) {
        setArrivalPopupOrderId(newlyArrivedId);
      }
    }
  }, [nowTick, hasOngoing, takeoutOrders, onUpdateTakeoutOrders]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChatOrderId, takeoutOrders]);

  const startCheckoutFlow = (ctx: DraftOrderContext) => {
    setDraftOrder(ctx);
    setCheckoutStep('addons');
    setSelectedDishOptions([]);
    setSpiceLevel('不要辣');
    setFoodNoteDraft('');
    setRiderNoteDraft('');
    setAddonQtyMap({});
    setEditableAddress(deliveryAddressLabel);
    setCardSwipePhase('idle');
  };

  const dishOptionsList = useMemo(
    () => (draftOrder ? analyzeDishCustomizationOptions(draftOrder.foodTitle) : []),
    [draftOrder]
  );

  const groupedDishOptions = useMemo(() => {
    const groups: Array<{ category: string; items: DishCustomOption[] }> = [];
    const indexMap = new Map<string, number>();
    for (const opt of dishOptionsList) {
      let idx = indexMap.get(opt.category);
      if (idx === undefined) {
        idx = groups.length;
        indexMap.set(opt.category, idx);
        groups.push({ category: opt.category, items: [] });
      }
      groups[idx].items.push(opt);
    }
    return groups;
  }, [dishOptionsList]);

  const currentShopAddons = useMemo(() => {
    if (!draftOrder) return [];
    return ADDON_CATALOG.filter((a) => a.shopName === draftOrder.shopName);
  }, [draftOrder]);

  const selectedCustomOptions = useMemo(
    () => dishOptionsList.filter((opt) => selectedDishOptions.includes(opt.id)),
    [dishOptionsList, selectedDishOptions]
  );

  const dishExtrasSum = useMemo(
    () => selectedCustomOptions.reduce((sum, opt) => sum + opt.deltaPrice, 0),
    [selectedCustomOptions]
  );

  const selectedAddonsList = useMemo(() => {
    if (!draftOrder) return [];
    return currentShopAddons
      .filter((a) => (addonQtyMap[a.id] || 0) > 0)
      .map((a) => ({
        id: a.id,
        title: a.title,
        price: a.price,
        qty: addonQtyMap[a.id] || 0,
        photo: a.photo,
      }));
  }, [addonQtyMap, currentShopAddons, draftOrder]);

  const checkoutAddonsSum = useMemo(
    () => selectedAddonsList.reduce((sum, a) => sum + a.price * a.qty, 0),
    [selectedAddonsList]
  );

  const goodsSubtotal = draftOrder
    ? Number((draftOrder.foodPrice + dishExtrasSum + checkoutAddonsSum).toFixed(2))
    : 0;

  const discountInfo = useMemo(
    () => computeThresholdDiscount(draftOrder?.shopName || '', goodsSubtotal),
    [draftOrder?.shopName, goodsSubtotal]
  );

  const checkoutTotal = draftOrder
    ? Math.max(
        0.5,
        Number((goodsSubtotal + draftOrder.deliveryFee - discountInfo.discount).toFixed(2))
      )
    : 0;

  const finalizeTakeoutOrder = () => {
    if (!draftOrder) return;
    const now = Date.now();
    const lastRiderName = takeoutOrders[0]?.riderName;
    const eligibleRiders = RIDER_POOL.filter((r) => r.name !== lastRiderName);
    const rider = eligibleRiders[Math.floor(Math.random() * eligibleRiders.length)] || RIDER_POOL[0];

    const lastRouteIdx = takeoutOrders[0]?.routeIndex;
    const routeIndices = ROUTE_TEMPLATES.map((_, idx) => idx).filter((idx) => idx !== lastRouteIdx);
    const chosenRouteIdx =
      routeIndices[Math.floor(Math.random() * routeIndices.length)] ??
      Math.floor(Math.random() * ROUTE_TEMPLATES.length);
    const template = ROUTE_TEMPLATES[chosenRouteIdx];

    const receiptNo = `TK-${String(now).slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const finalAddress = cleanTakeoutAddress(editableAddress || deliveryAddressLabel);

    const newOrder: TakeoutDeliveryOrder = {
      id: `tk_${now}_${Math.random().toString(36).slice(2, 5)}`,
      receiptNo,
      foodTitle: draftOrder.foodTitle,
      foodPhoto: draftOrder.photo,
      shopName: draftOrder.shopName,
      spiceLevel,
      dishCustomizations: selectedCustomOptions.map((o) =>
        o.deltaPrice > 0 ? `${o.label}(+¥${o.deltaPrice})` : o.label
      ),
      discountAmount: discountInfo.discount,
      foodNote: foodNoteDraft.trim() || undefined,
      riderNote: riderNoteDraft.trim() || undefined,
      addons: selectedAddonsList.length > 0 ? selectedAddonsList : undefined,
      price: checkoutTotal,
      deliveryFee: draftOrder.deliveryFee,
      recipientName: deliveryRecipient,
      addressLabel: finalAddress,
      userLat: gpsLocation?.lat || 25.033,
      userLon: gpsLocation?.lon || 121.565,
      originLat: (gpsLocation?.lat || 25.033) + 0.008,
      originLon: (gpsLocation?.lon || 121.565) - 0.008,
      stage: 'assigning_rider',
      assignDurationMs: 42000, // 42s combined merchant prep/packing + rider handoff (no countdown shown)
      deliveryDurationMs: 30000, // 30s rider transit
      pauseDurationMs: 0,
      createdAt: now,
      routeIndex: chosenRouteIdx,
      riderName: rider.name,
      riderPhone: rider.phone,
      riderRating: rider.rating,
      routeTurnSteps: template.map((p) => p.instruction),
      riderMessages: [
        {
          id: `rm_${now}_init`,
          sender: 'system',
          text: `订单已发送至「${draftOrder.shopName}」，商家正在制作打包，随后将转交骑手 ${rider.name} 配送`,
          at: now,
        },
      ],
    };

    onDeductWallet(checkoutTotal, `外卖 · ${draftOrder.foodTitle}`, `${draftOrder.shopName} · 送往 ${finalAddress}`);
    onUpdateTakeoutOrders((prev) => [newOrder, ...prev]);
    setDraftOrder(null);
    setCardSwipePhase('idle');
    setActiveTab('track');
    setActiveReceiptOrderId(newOrder.id);
  };

  const handleConfirmCardSwipePay = () => {
    if (!draftOrder) return;
    if (walletBalance < checkoutTotal) {
      showToast(`钱包余额不足 ¥${checkoutTotal.toFixed(2)}`);
      return;
    }
    setCardSwipePhase('waiting');
    window.setTimeout(() => {
      playPaymentSuccessChime();
      setCardSwipePhase('success');
      window.setTimeout(() => {
        finalizeTakeoutOrder();
      }, 950);
    }, 1750);
  };

  const handleSignReceipt = (orderId: string) => {
    playReceiptSignBeep();
    onUpdateTakeoutOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              signedAt: o.signedAt || Date.now(),
              stage: o.stage === 'arrived_pause' ? 'completed' : o.stage,
            }
          : o
      )
    );
    showToast('滴滴 · 电子收据已签收');
    if (arrivalPopupOrderId === orderId) {
      setArrivalPopupOrderId(null);
    }
  };

  const handleSendRiderMessage = (orderId: string, overrideText?: string) => {
    const text = (overrideText ?? riderChatDraft).trim();
    if (!text) return;
    const target = takeoutOrders.find((o) => o.id === orderId);
    if (!target) return;

    const now = Date.now();
    let riderReply = '收到收到，我这边注意到了，马上按您的要求处理！';
    if (/门口|桌|外卖柜|门外/.test(text)) {
      riderReply = '好的没问题！到了我直接轻拿轻放放在指定位置，然后发消息通知您～';
    } else if (/电话|敲门|别按门铃|静音/.test(text)) {
      riderReply = '明白！我到门牌位置就不按门铃了，到了第一时间给您消息提醒。';
    } else if (/下楼|上来|马上/.test(text)) {
      riderReply =
        target.stage === 'completed'
          ? '我已经送到这边交接啦，您看方便拿一下～'
          : '好哒，前面顺着路转弯过来，到了马上通知您！';
    } else if (/快|到哪|多久/.test(text)) {
      riderReply =
        target.stage === 'delivering'
          ? '正在按街区导航路线转弯直行过去，餐品放在保温箱里很稳，很快到！'
          : target.stage === 'assigning_rider'
          ? '商家还在加紧制作打包中，一拿到餐我马上出发！'
          : '已经送达了哦，记得查看电子收据签收～';
    }

    onUpdateTakeoutOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              riderMessages: [
                ...(o.riderMessages || []),
                { id: `rm_u_${now}`, sender: 'user', text, at: now },
                { id: `rm_r_${now + 1}`, sender: 'rider', text: riderReply, at: now + 600 },
              ],
            }
          : o
      )
    );
    if (!overrideText) setRiderChatDraft('');
  };

  const handleSimulateRiderCall = (order: TakeoutDeliveryOrder) => {
    const note =
      order.stage === 'completed'
        ? `“您好，这单外卖已经送到「${cleanTakeoutAddress(order.addressLabel)}」了，趁热吃呀！”`
        : order.stage === 'assigning_rider'
        ? `“您好我是骑手${order.riderName || '林家豪'}，正在商家这边等出餐打包，拿上餐品立刻出发！”`
        : `“您好我是骑手${order.riderName || '林家豪'}，正顺着路线转弯往您这边赶呢！”`;
    setSimulatedCallInfo({
      riderName: order.riderName || '林家豪',
      riderPhone: order.riderPhone || '136-8419-2074',
      note,
    });
  };

  const ongoingCount = takeoutOrders.filter((o) => o.stage !== 'completed').length;
  const activeChatOrder = takeoutOrders.find((o) => o.id === activeChatOrderId) || null;
  const activeReceiptOrder = takeoutOrders.find((o) => o.id === activeReceiptOrderId) || null;
  const arrivalPopupOrder = takeoutOrders.find((o) => o.id === arrivalPopupOrderId) || null;

  return (
    <div className="flex-1 flex flex-col bg-[#F6F7F9] text-zinc-900 overflow-hidden relative">
      <PhoneStatusBar timeText={timeText} tone="dark" />

      {/* Top Navigation */}
      <div className="px-4 py-2.5 bg-white border-b border-zinc-200/80 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-700"
          aria-label="返回桌面"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="text-center min-w-0">
          <div className="text-[14px] font-extrabold text-zinc-900 leading-tight">专送外卖</div>
          <div className="text-[10px] text-zinc-500 truncate max-w-[200px]">
            配送至：{deliveryAddressLabel}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('receipts')}
          className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-700"
          aria-label="电子收据"
        >
          <ReceiptText className="w-4 h-4" />
        </button>
      </div>

      {/* Sub Tabs */}
      <div className="px-3 pt-2.5 pb-1.5 bg-white border-b border-zinc-200/70 shrink-0">
        <div className="grid grid-cols-3 gap-1.5 bg-zinc-100 p-1 rounded-xl">
          {[
            { id: 'order' as const, label: '点外卖' },
            {
              id: 'track' as const,
              label: ongoingCount > 0 ? `配送中(${ongoingCount})` : '配送动态',
            },
            {
              id: 'receipts' as const,
              label: takeoutOrders.length > 0 ? `电子收据(${takeoutOrders.length})` : '电子收据',
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-8 rounded-lg text-[11.5px] font-bold transition-colors ${
                activeTab === tab.id
                  ? 'bg-zinc-900 text-white shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div className="mx-3 mt-2 px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-[11px] font-bold flex items-center gap-1.5 shadow-md animate-bubble-pop shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3 phone-scroll">
        {/* TAB 1: 点外卖 */}
        {activeTab === 'order' && (
          <>
            {/* Preset Delivery Address Strip (Only up to 号, no parentheses!) */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-4 h-4 text-zinc-900 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-extrabold text-zinc-900 truncate">
                      {deliveryRecipient} · {deliveryAddressLabel}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      预设收餐地址（只写到号） · 商家制作后由专送骑士配送
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 shrink-0">
                  余额 ¥{walletBalance.toFixed(0)}
                </span>
              </div>
              {addresses.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 phone-scroll">
                  {addresses.map((addr) => {
                    const selected = addr.id === activeAddress?.id;
                    const cleanLabel = cleanTakeoutAddress(addr.districtName);
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => setSelectedAddressId(addr.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border shrink-0 transition-colors ${
                          selected
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-zinc-50 text-zinc-600 border-zinc-200'
                        }`}
                      >
                        {addr.isDefault ? '预设 · ' : ''}
                        {cleanLabel}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Shop Filter Strip + Multi-Dish Menu List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="text-xs font-extrabold text-zinc-800 flex items-center gap-1.5">
                  <Utensils className="w-3.5 h-3.5 text-zinc-700" />
                  <span>周边人气商户 · 多样餐点</span>
                </div>
                <span className="text-[10.5px] text-zinc-400">
                  {TAKEOUT_SHOPS.length} 家餐厅
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 phone-scroll">
                <button
                  type="button"
                  onClick={() => setSelectedShopFilter('全部店铺')}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border shrink-0 transition-colors ${
                    selectedShopFilter === '全部店铺'
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  全部店铺 ({TAKEOUT_MENU.length})
                </button>
                {TAKEOUT_SHOPS.map((sName) => {
                  const promo = getShopDiscountSummaryBadge(sName);
                  const active = selectedShopFilter === sName;
                  return (
                    <button
                      key={sName}
                      type="button"
                      onClick={() => setSelectedShopFilter(sName)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border shrink-0 transition-colors flex items-center gap-1 ${
                        active
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      <span>{sName}</span>
                      {promo && (
                        <span
                          className={`text-[9px] px-1 py-0.2 rounded ${
                            active ? 'bg-white/20 text-white' : 'bg-zinc-100 text-zinc-600'
                          }`}
                        >
                          惠
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-2">
                {TAKEOUT_MENU.filter(
                  (item) => selectedShopFilter === '全部店铺' || item.shopName === selectedShopFilter
                ).map((item) => {
                  const promoBadge = getShopDiscountSummaryBadge(item.shopName);
                  return (
                    <div
                      key={item.id}
                      className="bg-white border border-zinc-200 rounded-2xl p-2.5 flex items-center gap-2.5 shadow-2xs"
                    >
                      <img
                        src={item.photo}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-xl object-cover border border-zinc-200/80 shrink-0 bg-zinc-100"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 font-bold shrink-0">
                            {item.shopName}
                          </span>
                          {promoBadge ? (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 font-bold shrink-0">
                              {promoBadge}
                            </span>
                          ) : (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-50 text-zinc-400 border border-zinc-200/70 shrink-0">
                              暂无满减
                            </span>
                          )}
                        </div>
                        <div className="text-[12.5px] font-extrabold text-zinc-900 truncate">
                          {item.title}
                        </div>
                        <div className="text-[10px] text-zinc-500 truncate">{item.prepHint}</div>
                        <div className="text-[11.5px] font-extrabold text-zinc-900 tabular-nums pt-0.5">
                          ¥{item.price}{' '}
                          <span className="text-[10px] font-normal text-zinc-400">
                            配送费 ¥{item.deliveryFee}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          startCheckoutFlow({
                            foodTitle: item.title,
                            shopName: item.shopName,
                            foodPrice: item.price,
                            deliveryFee: item.deliveryFee,
                            photo: item.photo,
                          })
                        }
                        className="h-9 px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold shrink-0 active:scale-95 transition-transform"
                      >
                        点餐
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Add-on / Custom Dish Input (加购商品) */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-3 space-y-2 shadow-2xs">
              <div className="text-[11.5px] font-extrabold text-zinc-900 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                <span>加购商品</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-500 mb-1">所属餐厅名称</label>
                  <input
                    type="text"
                    value={customShopName}
                    onChange={(e) => setCustomShopName(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 focus:outline-none focus:border-zinc-400"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-500 mb-1">餐点价格 (¥)</label>
                  <input
                    type="number"
                    min="1"
                    value={customFoodPrice}
                    onChange={(e) => setCustomFoodPrice(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 tabular-nums focus:outline-none focus:border-zinc-400"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-zinc-500 mb-1">商品名称</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customFoodName}
                    onChange={(e) => setCustomFoodName(e.target.value)}
                    className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 focus:outline-none focus:border-zinc-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const cleanName = customFoodName.trim();
                      if (!cleanName) {
                        showToast('请填写餐品名称');
                        return;
                      }
                      const p = Number(parseFloat(customFoodPrice || '32') || 32);
                      startCheckoutFlow({
                        foodTitle: cleanName,
                        shopName: customShopName.trim() || '城心特选厨房',
                        foodPrice: p,
                        deliveryFee: 3,
                        photo: inferPhotoForCustomFood(cleanName),
                      });
                      setCustomFoodName('');
                    }}
                    className="h-9 px-3.5 rounded-xl bg-zinc-900 text-white text-xs font-bold shrink-0"
                  >
                    加购点单
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: 配送动态 & 制作打包阶段(42s总长不显示秒数) & 多变路径(30s不显示秒数) */}
        {activeTab === 'track' && (
          <div className="space-y-3">
            {takeoutOrders.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-2xl p-8 text-center space-y-2">
                <Navigation className="w-7 h-7 text-zinc-300 mx-auto" />
                <div className="text-xs font-bold text-zinc-700">还没有进行中的外卖订单</div>
                <button
                  type="button"
                  onClick={() => setActiveTab('order')}
                  className="px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-bold"
                >
                  去点一份外卖
                </button>
              </div>
            ) : (
              takeoutOrders.map((tk, orderIdx) => {
                const routeIdx =
                  typeof tk.routeIndex === 'number'
                    ? tk.routeIndex % ROUTE_TEMPLATES.length
                    : orderIdx % ROUTE_TEMPLATES.length;
                const routePoints = ROUTE_TEMPLATES[routeIdx];
                const assignMs = tk.assignDurationMs || 42000;
                const deliveryMs = tk.deliveryDurationMs || 30000;

                const assignElapsed = Math.max(0, nowTick - tk.createdAt);
                const assignPct =
                  tk.stage === 'assigning_rider'
                    ? Math.min(99, Math.max(5, (assignElapsed / assignMs) * 100))
                    : 100;
                // First half: merchant making & packing; second half: assigning rider & handoff
                const isHandoffSubStage =
                  tk.stage === 'assigning_rider' && assignElapsed >= assignMs * 0.52;

                const travelElapsed = tk.assignedAt ? nowTick - tk.assignedAt : 0;
                const travelPct =
                  tk.stage === 'delivering'
                    ? Math.min(1, Math.max(0.01, travelElapsed / deliveryMs))
                    : tk.stage === 'completed' || tk.stage === 'arrived_pause'
                    ? 1
                    : 0;

                const pos = computePointAlongPolyline(routePoints, travelPct);
                const currentStep =
                  routePoints[pos.activeStepIdx] || routePoints[routePoints.length - 1];
                const stepInstruction =
                  tk.stage === 'completed'
                    ? '已完成配送 · 餐品已送达'
                    : currentStep.instruction;

                const polylineAttr = routePoints.map((p) => `${p.x},${p.y}`).join(' ');
                const unreadMsgs = (tk.riderMessages || []).length;
                const cleanAddr = cleanTakeoutAddress(tk.addressLabel);

                return (
                  <div
                    key={tk.id}
                    className="bg-white border border-zinc-200 rounded-[22px] p-3.5 space-y-2.5 shadow-2xs"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {tk.foodPhoto && (
                          <img
                            src={tk.foodPhoto}
                            alt={tk.foodTitle}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-xl object-cover border border-zinc-200 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-[13px] font-extrabold text-zinc-900 truncate">
                            {tk.foodTitle}
                          </div>
                          <div className="text-[10.5px] text-zinc-500 truncate">
                            {tk.shopName} · 送往 {cleanAddr}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          tk.stage === 'completed'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : tk.stage === 'assigning_rider'
                            ? isHandoffSubStage
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-zinc-100 text-zinc-700 border border-zinc-200'
                            : 'bg-sky-50 text-sky-700 border border-sky-200'
                        }`}
                      >
                        {tk.stage === 'assigning_rider'
                          ? isHandoffSubStage
                            ? '交接骑手中'
                            : '商家制作中'
                          : tk.stage === 'delivering'
                          ? '骑手配送中'
                          : '已送达 ✓'}
                      </span>
                    </div>

                    {/* Merchant Prep -> Rider Assignment Bar (NO remaining seconds shown!) */}
                    {tk.stage === 'assigning_rider' && (
                      <div className="space-y-1.5 py-1.5 px-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                        <div className="flex items-center justify-between text-[11px] text-zinc-700">
                          <span className="inline-flex items-center gap-1.5 font-bold">
                            <Clock className="w-3.5 h-3.5 text-zinc-700 animate-spin" />
                            <span>
                              {isHandoffSubStage
                                ? `已打包好 · 正交接给骑手 ${tk.riderName || '林家豪'}…`
                                : '商家正在制作并细致打包中…'}
                            </span>
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-zinc-200 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-zinc-900 transition-all duration-300"
                            style={{ width: `${assignPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[9.5px] text-zinc-400">
                          <span className={!isHandoffSubStage ? 'text-zinc-800 font-bold' : ''}>
                            1. 商家制作打包
                          </span>
                          <span className={isHandoffSubStage ? 'text-zinc-800 font-bold' : ''}>
                            2. 分配并交接骑手
                          </span>
                          <span>3. 骑手配送送达</span>
                        </div>
                      </div>
                    )}

                    {/* Multi-Turn Street Route Map (No countdown seconds, distinct routes!) */}
                    {tk.stage !== 'assigning_rider' && (
                      <div className="rounded-2xl border border-zinc-200 bg-[#F0F4F8] p-2.5 space-y-2">
                        <div className="rounded-xl bg-zinc-900 text-white px-2.5 py-2 flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                            {currentStep.turnType === 'right' ? (
                              <CornerUpRight className="w-4 h-4 text-emerald-300" />
                            ) : currentStep.turnType === 'left' ? (
                              <CornerUpLeft className="w-4 h-4 text-sky-300" />
                            ) : (
                              <ArrowUp className="w-4 h-4 text-white" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold leading-snug truncate">
                              {stepInstruction}
                            </div>
                            <div className="text-[9.5px] text-zinc-400">
                              {tk.stage === 'delivering'
                                ? `骑手 ${tk.riderName} 正在沿路线稳速派送`
                                : '全程配送完毕 · 已送达收餐位置'}
                            </div>
                          </div>
                        </div>

                        <svg
                          viewBox="0 0 264 140"
                          className="w-full h-36 rounded-xl bg-[#F8FAFC] border border-zinc-200/80"
                        >
                          {/* City blocks */}
                          <rect x="38" y="14" width="44" height="24" rx="4" fill="#E2E8F0" opacity="0.65" />
                          <rect x="122" y="14" width="44" height="24" rx="4" fill="#E2E8F0" opacity="0.65" />
                          <rect x="38" y="54" width="60" height="24" rx="4" fill="#E2E8F0" opacity="0.65" />
                          <rect x="122" y="58" width="62" height="24" rx="4" fill="#E2E8F0" opacity="0.65" />
                          <rect x="206" y="64" width="44" height="58" rx="4" fill="#E2E8F0" opacity="0.55" />
                          <rect x="38" y="98" width="146" height="28" rx="4" fill="#E2E8F0" opacity="0.55" />

                          {/* Street road network */}
                          <g stroke="#CBD5E1" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none">
                            <path d="M 10 28 H 254" />
                            <path d="M 10 74 H 254" />
                            <path d="M 10 120 H 254" />
                            <path d="M 26 10 V 134" />
                            <path d="M 110 10 V 134" />
                            <path d="M 196 10 V 134" />
                          </g>

                          {/* Route */}
                          <polyline
                            points={polylineAttr}
                            fill="none"
                            stroke="#94A3B8"
                            strokeWidth="4.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity="0.45"
                          />
                          <polyline
                            points={polylineAttr}
                            fill="none"
                            stroke="#0284C7"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeDasharray="6 4"
                          />

                          {/* Turn corner nodes */}
                          {routePoints.slice(1, -1).map((pt, idx) => (
                            <circle
                              key={idx}
                              cx={pt.x}
                              cy={pt.y}
                              r="2.4"
                              fill="#FFFFFF"
                              stroke="#0284C7"
                              strokeWidth="1.4"
                            />
                          ))}

                          {/* Merchant Origin */}
                          <circle cx={routePoints[0].x} cy={routePoints[0].y} r="6" fill="#18181B" />
                          <text
                            x={Math.min(220, Math.max(30, routePoints[0].x + 18))}
                            y={routePoints[0].y + 11}
                            textAnchor="middle"
                            fontSize="7.5"
                            fontWeight="bold"
                            fill="#334155"
                          >
                            商家取餐
                          </text>

                          {/* User Destination */}
                          {(() => {
                            const end = routePoints[routePoints.length - 1];
                            return (
                              <>
                                <circle cx={end.x} cy={end.y} r="11" fill="#10B981" fillOpacity="0.2" />
                                <circle
                                  cx={end.x}
                                  cy={end.y}
                                  r="5.5"
                                  fill="#10B981"
                                  stroke="#FFFFFF"
                                  strokeWidth="1.6"
                                />
                                <text
                                  x={end.x - 6}
                                  y={end.y + 15}
                                  textAnchor="middle"
                                  fontSize="7.5"
                                  fontWeight="bold"
                                  fill="#047857"
                                >
                                  收餐点
                                </text>
                              </>
                            );
                          })()}

                          {/* Live Rider Scooter Marker */}
                          <g
                            transform={`translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(
                              1
                            )}) rotate(${pos.angleDeg.toFixed(1)})`}
                          >
                            <circle r="9.5" fill="#F59E0B" fillOpacity="0.26" />
                            <circle r="5.8" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.5" />
                            <polygon points="4,-2.5 8,0 4,2.5" fill="#FFFFFF" />
                          </g>
                        </svg>
                      </div>
                    )}

                    {/* Rider Contact Strip */}
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-extrabold text-zinc-900 truncate">
                          骑手 {tk.riderName || '林家豪'}
                        </div>
                        <div className="text-[10px] text-zinc-500 truncate">
                          {tk.riderRating || '4.9分 · 专送骑士'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSimulateRiderCall(tk)}
                          className="h-8 px-2.5 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          <span>打电话</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveChatOrderId(tk.id)}
                          className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>联系骑手{unreadMsgs > 1 ? `(${unreadMsgs})` : ''}</span>
                        </button>
                      </div>
                    </div>

                    {/* Footer: price + View Light-Gray Receipt */}
                    <div className="flex items-center justify-between pt-1 border-t border-zinc-100 text-[11px]">
                      <span className="font-extrabold text-zinc-900 tabular-nums">
                        实付 ¥{tk.price.toFixed(2)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {tk.stage === 'completed' && !tk.signedAt && (
                          <button
                            type="button"
                            onClick={() => handleSignReceipt(tk.id)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 text-white font-bold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            <span>签收收据</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveReceiptOrderId(tk.id)}
                          className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold inline-flex items-center gap-1"
                        >
                          <ReceiptText className="w-3 h-3 text-zinc-600" />
                          <span>电子收据</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: 浅灰色电子收据列表 */}
        {activeTab === 'receipts' && (
          <div className="space-y-3">
            {takeoutOrders.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-2xl p-8 text-center space-y-2">
                <ReceiptText className="w-7 h-7 text-zinc-300 mx-auto" />
                <div className="text-xs font-bold text-zinc-600">暂无外卖电子收据</div>
              </div>
            ) : (
              takeoutOrders.map((ord) => (
                <LightGrayElectronicReceipt
                  key={ord.id}
                  order={ord}
                  onSignReceipt={handleSignReceipt}
                />
              ))
            )}
          </div>
        )}
      </div>

      {/* Multi-Step Checkout Modal: Food Note & Add-ons -> Rider Note & Address -> Card Swipe Pay */}
      {draftOrder && (
        <div
          onClick={() => {
            if (cardSwipePhase === 'idle') setDraftOrder(null);
          }}
          className="absolute inset-0 z-40 bg-black/50 backdrop-blur-xs flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[88%] rounded-t-[26px] bg-white border-t border-zinc-200 flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Modal Header */}
            <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between shrink-0">
              <div className="text-[13.5px] font-extrabold text-zinc-900">
                {checkoutStep === 'addons'
                  ? '配菜定制、辣度与加购优惠'
                  : checkoutStep === 'rider_note'
                  ? '确认地址与给骑手备注'
                  : '刷卡确认付款'}
              </div>
              {cardSwipePhase === 'idle' && (
                <button
                  type="button"
                  onClick={() => setDraftOrder(null)}
                  className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 phone-scroll">
              {/* Step 1: Dish Analyzer Customization + Add-ons + Spice (Single Select) + Bottom Food Note (No Placeholder) */}
              {checkoutStep === 'addons' && (
                <>
                  <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-3 flex items-center gap-3">
                    <img
                      src={draftOrder.photo}
                      alt={draftOrder.foodTitle}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-xl object-cover border border-zinc-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10.5px] font-bold text-zinc-500">
                        餐厅：{draftOrder.shopName}
                      </div>
                      <div className="text-[13px] font-extrabold text-zinc-900 truncate">
                        {draftOrder.foodTitle}
                      </div>
                      <div className="text-xs font-extrabold text-zinc-900 tabular-nums mt-0.5">
                        ¥{draftOrder.foodPrice.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  {/* Full-reduction threshold discount banner (only when shop participates in discounts) */}
                  <div
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-[11px] ${
                      discountInfo.hasPromo
                        ? 'bg-zinc-100 border-zinc-300 text-zinc-800'
                        : 'bg-zinc-50 border-zinc-200 text-zinc-500'
                    }`}
                  >
                    <span className="font-extrabold">{discountInfo.tierLabel}</span>
                    <span className="font-semibold shrink-0 text-zinc-600">{discountInfo.nextHint}</span>
                  </div>

                  {/* Categorized Customization Groups (cleanly spaced, never cramped) */}
                  <div className="space-y-3">
                    {groupedDishOptions.map((grp) => (
                      <div
                        key={grp.category}
                        className="rounded-2xl bg-zinc-50 border border-zinc-200/80 p-3 space-y-2"
                      >
                        <div className="text-[11px] font-extrabold text-zinc-700 tracking-wide">
                          {grp.category}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {grp.items.map((opt) => {
                            const active = selectedDishOptions.includes(opt.id);
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setSelectedDishOptions((prev) =>
                                    prev.includes(opt.id)
                                      ? prev.filter((id) => id !== opt.id)
                                      : [...prev, opt.id]
                                  )
                                }
                                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                                  active
                                    ? 'bg-zinc-900 text-white border-zinc-900'
                                    : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                                }`}
                              >
                                {opt.label}
                                {opt.deltaPrice > 0 ? ` +¥${opt.deltaPrice}` : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Single-select Spice Level */}
                  <div className="rounded-2xl bg-zinc-50 border border-zinc-200/80 p-3 space-y-2">
                    <div className="text-[11px] font-extrabold text-zinc-700">
                      辣度选择（单选）
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {SPICE_LEVELS.map((lvl) => {
                        const selected = spiceLevel === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setSpiceLevel(lvl)}
                            className={`h-9 rounded-xl text-xs font-bold border transition-colors ${
                              selected
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                            }`}
                          >
                            {lvl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Strictly Same-Shop Add-on Items */}
                  <div className="space-y-2">
                    <div className="text-xs font-extrabold text-zinc-800 flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5 text-zinc-700" />
                      <span>「{draftOrder.shopName}」店内加购单品</span>
                    </div>
                    {currentShopAddons.length === 0 ? (
                      <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-[11px] text-zinc-400">
                        该店铺暂无额外加购单品
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {currentShopAddons.map((ad) => {
                          const qty = addonQtyMap[ad.id] || 0;
                          return (
                            <div
                              key={ad.id}
                              className="rounded-xl border border-zinc-200 bg-white p-2.5 flex items-center gap-2.5"
                            >
                              <img
                                src={ad.photo}
                                alt={ad.title}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-lg object-cover border border-zinc-200 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-zinc-900 truncate">
                                  {ad.title}
                                </div>
                                <div className="text-[10.5px] text-zinc-500">
                                  {ad.shopName} · ¥{ad.price.toFixed(2)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {qty > 0 && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setAddonQtyMap((prev) => ({
                                          ...prev,
                                          [ad.id]: Math.max(0, (prev[ad.id] || 0) - 1),
                                        }))
                                      }
                                      className="w-7 h-7 rounded-lg bg-zinc-100 text-zinc-700 flex items-center justify-center"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="w-5 text-center text-xs font-extrabold tabular-nums">
                                      {qty}
                                    </span>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAddonQtyMap((prev) => ({
                                      ...prev,
                                      [ad.id]: (prev[ad.id] || 0) + 1,
                                    }))
                                  }
                                  className="w-7 h-7 rounded-lg bg-zinc-900 text-white flex items-center justify-center"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Bottom Food Note Input (STRICTLY NO placeholder attribute!) */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-extrabold text-zinc-800">
                      食物备注
                    </label>
                    <input
                      type="text"
                      value={foodNoteDraft}
                      onChange={(e) => setFoodNoteDraft(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 focus:outline-none focus:border-zinc-400"
                    />
                  </div>
                </>
              )}

              {/* Step 2: Address (only up to 号, no parentheses) & Rider Note */}
              {checkoutStep === 'rider_note' && (
                <>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-extrabold text-zinc-800">
                      收餐地址（写到号即可）
                    </label>
                    <input
                      type="text"
                      value={editableAddress}
                      onChange={(e) => setEditableAddress(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 focus:outline-none focus:border-zinc-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-extrabold text-zinc-800">
                      给骑手备注
                    </label>
                    <input
                      type="text"
                      value={riderNoteDraft}
                      onChange={(e) => setRiderNoteDraft(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 focus:outline-none focus:border-zinc-400"
                    />
                  </div>

                  <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>餐品与加购合计</span>
                      <span className="tabular-nums font-bold text-zinc-900">
                        ¥{goodsSubtotal.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>专送配送费</span>
                      <span className="tabular-nums">¥{draftOrder.deliveryFee.toFixed(2)}</span>
                    </div>
                    {discountInfo.discount > 0 && (
                      <div className="flex items-center justify-between text-emerald-700 font-bold">
                        <span>满额折扣</span>
                        <span className="tabular-nums">-¥{discountInfo.discount.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="pt-1.5 border-t border-zinc-200 flex items-center justify-between font-extrabold text-zinc-900">
                      <span>待付款总额</span>
                      <span className="text-sm tabular-nums">¥{checkoutTotal.toFixed(2)}</span>
                    </div>
                  </div>
                </>
              )}

              {/* Step 3: NFC Card Swipe Payment */}
              {checkoutStep === 'payment' && (
                <div className="space-y-4">
                  {cardSwipePhase === 'idle' && (
                    <>
                      <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-500">订单餐品</span>
                          <span className="font-bold text-zinc-900">{draftOrder.foodTitle}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-500">配送地址</span>
                          <span className="font-semibold text-zinc-800">
                            {cleanTakeoutAddress(editableAddress)}
                          </span>
                        </div>
                        {foodNoteDraft.trim() && (
                          <div className="flex items-center justify-between">
                            <span className="text-zinc-500">食物备注</span>
                            <span className="font-semibold text-zinc-800">{foodNoteDraft}</span>
                          </div>
                        )}
                        {riderNoteDraft.trim() && (
                          <div className="flex items-center justify-between">
                            <span className="text-zinc-500">骑手备注</span>
                            <span className="font-semibold text-zinc-800">{riderNoteDraft}</span>
                          </div>
                        )}
                        <div className="pt-2 border-t border-zinc-200 flex items-center justify-between">
                          <span className="font-extrabold text-zinc-900">应付金额</span>
                          <span className="text-lg font-black text-zinc-900 tabular-nums">
                            ¥{checkoutTotal.toFixed(2)}
                          </span>
                        </div>
                      </div>
                      <div className="text-[11px] text-zinc-500 text-center">
                        点击下方按钮后将唤出 NFC 感应刷卡动画并扣款 ¥{checkoutTotal.toFixed(2)}
                      </div>
                    </>
                  )}

                  {cardSwipePhase === 'waiting' && (
                    <div className="space-y-3 text-center">
                      <div className="relative h-52 flex flex-col items-center justify-end overflow-hidden rounded-2xl bg-zinc-950 border border-zinc-800 p-3">
                        <div className="relative w-44 rounded-t-2xl rounded-b-xl bg-gradient-to-b from-zinc-700 via-zinc-800 to-zinc-900 border border-zinc-600/80 pt-3 pb-2.5 px-3 shadow-2xl">
                          <div className="flex items-center justify-between text-[9px] text-zinc-400 mb-1.5">
                            <span className="font-mono tracking-wider">NFC READER</span>
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                          </div>
                          <div className="relative h-14 rounded-xl bg-zinc-950 border border-emerald-400/50 flex flex-col items-center justify-center">
                            <div className="w-9 h-9 rounded-full border border-emerald-400/35 flex items-center justify-center">
                              <div className="w-5 h-5 rounded-full border border-emerald-400/80 animate-pulse" />
                            </div>
                            <span className="text-[8.5px] font-mono text-emerald-300 mt-0.5 tracking-widest">
                              感应区 TAP HERE
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-16 mx-auto rounded-full bg-zinc-700" />
                        </div>

                        <div className="absolute top-3 z-10 w-44 h-24 rounded-xl p-3 text-left text-white shadow-2xl bg-gradient-to-br from-zinc-800 via-zinc-900 to-black border border-white/20 flex flex-col justify-between animate-bounce">
                          <div className="flex items-center justify-between">
                            <div className="w-6 h-4 rounded-sm bg-amber-300/90 border border-amber-100/60" />
                            <span className="text-[9.5px] font-mono tracking-widest text-emerald-300">
                              NFC 刷卡感应中
                            </span>
                          </div>
                          <div>
                            <div className="text-[9.5px] text-white/70 truncate">
                              {draftOrder.shopName} · 外卖结算
                            </div>
                            <div className="text-base font-extrabold tabular-nums tracking-tight">
                              ¥{checkoutTotal.toFixed(2)}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="text-xs font-extrabold text-zinc-900">
                        卡片已贴放 NFC 感应口，正在刷卡扣款…
                      </div>
                    </div>
                  )}

                  {cardSwipePhase === 'success' && (
                    <div className="py-6 text-center space-y-3 animate-bubble-pop">
                      <div className="w-16 h-16 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/30">
                        <Check className="w-8 h-8 stroke-[2.8]" />
                      </div>
                      <div className="text-base font-extrabold text-zinc-900">刷卡付款成功</div>
                      <div className="text-2xl font-black text-zinc-950 tabular-nums">
                        ¥{checkoutTotal.toFixed(2)}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer Action Buttons */}
            {cardSwipePhase === 'idle' && (
              <div className="p-3.5 bg-white border-t border-zinc-200 flex items-center gap-2 shrink-0">
                {checkoutStep === 'addons' && (
                  <button
                    type="button"
                    onClick={() => setCheckoutStep('rider_note')}
                    className="w-full h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <span>下一步：填写骑手备注（小计 ¥{checkoutTotal.toFixed(2)}）</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}

                {checkoutStep === 'rider_note' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCheckoutStep('addons')}
                      className="h-11 px-4 rounded-xl bg-zinc-100 text-zinc-700 text-xs font-bold"
                    >
                      上一步
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckoutStep('payment')}
                      className="flex-1 h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <span>前往付款页面（¥{checkoutTotal.toFixed(2)}）</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}

                {checkoutStep === 'payment' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCheckoutStep('rider_note')}
                      className="h-11 px-4 rounded-xl bg-zinc-100 text-zinc-700 text-xs font-bold"
                    >
                      返回
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmCardSwipePay}
                      className="flex-1 h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>立即刷卡付款 ¥{checkoutTotal.toFixed(2)}</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Auto-Popup Arrival Notification Modal ("东西送到了他会自己弹出来") */}
      {arrivalPopupOrder && (
        <div
          onClick={() => setArrivalPopupOrderId(null)}
          className="absolute inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[332px] rounded-[26px] bg-white border border-zinc-200 p-4 shadow-2xl space-y-3 animate-bubble-pop"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                  <PackageCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-extrabold text-zinc-900">外卖已送达！</div>
                  <div className="text-[11px] text-zinc-500">
                    骑手 {arrivalPopupOrder.riderName || '林家豪'} 已送至{' '}
                    {cleanTakeoutAddress(arrivalPopupOrder.addressLabel)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArrivalPopupOrderId(null)}
                className="p-1 text-zinc-400 hover:text-zinc-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <LightGrayElectronicReceipt
              order={arrivalPopupOrder}
              onSignReceipt={handleSignReceipt}
            />
          </div>
        </div>
      )}

      {/* Rider Contact Chat Modal */}
      {activeChatOrder && (
        <div
          onClick={() => setActiveChatOrderId(null)}
          className="absolute inset-0 z-40 bg-black/45 backdrop-blur-xs flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-[78%] rounded-t-[26px] bg-white border-t border-zinc-200 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <div className="text-[13.5px] font-extrabold text-zinc-900 truncate">
                  联络骑手 · {activeChatOrder.riderName || '林家豪'}
                </div>
                <div className="text-[10.5px] text-zinc-500 truncate">
                  {activeChatOrder.foodTitle} ·{' '}
                  {activeChatOrder.stage === 'assigning_rider'
                    ? '商家打包交接中'
                    : activeChatOrder.stage === 'delivering'
                    ? '专送派送中'
                    : '已送达'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSimulateRiderCall(activeChatOrder)}
                  className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-700"
                  title="拨打骑手电话"
                >
                  <PhoneCall className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveChatOrderId(null)}
                  className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#F6F7F9] phone-scroll">
              {(activeChatOrder.riderMessages || []).map((m) =>
                m.sender === 'system' ? (
                  <div key={m.id} className="text-center text-[10px] text-zinc-400 px-3 py-1">
                    {m.text}
                  </div>
                ) : (
                  <div
                    key={m.id}
                    className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[78%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                        m.sender === 'user'
                          ? 'bg-zinc-900 text-white rounded-br-sm'
                          : 'bg-white border border-zinc-200 text-zinc-800 rounded-bl-sm shadow-2xs'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                )
              )}
              <div ref={chatBottomRef} />
            </div>

            <div className="p-3 bg-white border-t border-zinc-200 space-y-2 shrink-0">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 phone-scroll">
                {['放门口就好', '到了发消息告诉我', '我现在去拿餐', '麻烦别敲门'].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleSendRiderMessage(activeChatOrder.id, chip)}
                    className="px-2.5 py-1 rounded-full bg-zinc-100 hover:bg-zinc-200 text-[10.5px] font-bold text-zinc-700 shrink-0"
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={riderChatDraft}
                  onChange={(e) => setRiderChatDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendRiderMessage(activeChatOrder.id);
                  }}
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 focus:outline-none focus:border-zinc-400"
                />
                <button
                  type="button"
                  disabled={!riderChatDraft.trim()}
                  onClick={() => handleSendRiderMessage(activeChatOrder.id)}
                  className="h-9 px-3 rounded-xl bg-zinc-900 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>发送</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Light-Gray Receipt Modal Preview */}
      {activeReceiptOrder && (
        <div
          onClick={() => setActiveReceiptOrderId(null)}
          className="absolute inset-0 z-40 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[336px] space-y-2.5">
            <LightGrayElectronicReceipt
              order={activeReceiptOrder}
              onSignReceipt={handleSignReceipt}
            />
            <button
              type="button"
              onClick={() => setActiveReceiptOrderId(null)}
              className="w-full h-10 rounded-xl bg-white text-zinc-800 text-xs font-extrabold border border-zinc-200 shadow-sm"
            >
              关闭收据
            </button>
          </div>
        </div>
      )}

      {/* Simulated Rider Phone Call Overlay */}
      {simulatedCallInfo && (
        <div
          onClick={() => setSimulatedCallInfo(null)}
          className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[290px] rounded-[26px] bg-zinc-900 text-white p-5 space-y-3.5 text-center shadow-2xl border border-zinc-800"
          >
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center mx-auto animate-pulse">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold">{simulatedCallInfo.riderName}</div>
              <div className="text-[11px] text-zinc-400 font-mono mt-0.5">
                {simulatedCallInfo.riderPhone} · 通话中
              </div>
            </div>
            <p className="text-xs text-zinc-200 leading-relaxed bg-zinc-800/80 rounded-xl p-3">
              {simulatedCallInfo.note}
            </p>
            <button
              type="button"
              onClick={() => setSimulatedCallInfo(null)}
              className="w-full h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold"
            >
              挂断电话
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
