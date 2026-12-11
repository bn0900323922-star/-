import React, { useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  ShoppingCart,
  MapPin,
  User,
  Check,
  Gift,
  HandCoins,
  Plus,
  Trash2,
  Shuffle,
  X,
  PackageCheck,
  Store,
  Pencil,
  MessageSquare,
} from 'lucide-react';
import {
  FICTIONAL_DISTRICT_POOL,
  SHOP_CATEGORIES,
  SHOP_CATALOG,
  ShopCategory,
  ShopProduct,
} from '../../data/shopCatalog';
import {
  BuyerOrderExtra,
  BuyerProfile,
  BuyerReview,
  CharacterCard,
  FamilyCardInfo,
  MyShopState,
  ShopAddress,
  ShopNavTab,
  ShopOrder,
  UserLocationSnapshot,
  UserPersona,
} from '../../types';
import { AppHeader } from '../AppHeader';
import { ProductPhoto, ShippingAddressCard } from './ShopVisuals';
import { PaymentTicketModal } from './ChatInteractiveModals';
import { playCardTapWaitTone, playPaymentSuccessChime } from '../../utils/sound';
import {
  BuyerProfileView,
  MyShopView,
  loadMyShopState,
  saveMyShopState,
} from './ShopMarketplaceViews';

interface ShopAppProps {
  timeText: string;
  activeCharacter: CharacterCard;
  walletBalance: number;
  familyCard?: FamilyCardInfo;
  userPersona?: UserPersona;
  cart: Array<{ productId: string; quantity: number }>;
  orders: ShopOrder[];
  addresses: ShopAddress[];
  pendingProductJump?: { query: string; seq: number } | null;
  navTab?: ShopNavTab;
  onChangeNavTab?: (next: ShopNavTab) => void;
  myShopState?: MyShopState;
  onUpdateMyShopState?: (updater: (prev: MyShopState) => MyShopState) => void;
  buyerProfile?: BuyerProfile;
  onUpdateBuyerProfile?: (next: BuyerProfile) => void;
  buyerOrderExtras?: Record<string, BuyerOrderExtra>;
  onUpdateBuyerOrderExtras?: (
    updater: (prev: Record<string, BuyerOrderExtra>) => Record<string, BuyerOrderExtra>
  ) => void;
  buyerReviews?: BuyerReview[];
  onUpdateBuyerReviews?: (next: BuyerReview[]) => void;
  onBack: () => void;
  onUpdateCart: (next: Array<{ productId: string; quantity: number }>) => void;
  onUpdateAddresses: (next: ShopAddress[]) => void;
  onUpdateOrderAddress?: (orderId: string, nextAddress: ShopAddress) => void;
  onSelfPurchase: (
    items: Array<{ product: ShopProduct; qty: number }>,
    address: ShopAddress,
    usedFamilyCard?: boolean
  ) => void;
  onGiftToCharacter: (
    product: ShopProduct,
    address: ShopAddress,
    usedFamilyCard?: boolean
  ) => void;
  onRequestProxyPay: (product: ShopProduct, address: ShopAddress) => void;
  onSellerIncome?: (amount: number, title: string, subtitle: string) => void;
  onTopUpBalance?: () => void;
  onGoToChat: () => void;
  gpsLocation?: UserLocationSnapshot;
}

export const ShopApp: React.FC<ShopAppProps> = ({
  timeText,
  activeCharacter,
  walletBalance,
  familyCard,
  cart,
  orders,
  addresses,
  pendingProductJump,
  navTab: controlledNavTab,
  onChangeNavTab,
  myShopState: controlledShopState,
  onUpdateMyShopState,
  buyerProfile,
  onUpdateBuyerProfile,
  buyerOrderExtras,
  onUpdateBuyerOrderExtras,
  buyerReviews,
  onUpdateBuyerReviews,
  onBack,
  onUpdateCart,
  onUpdateAddresses,
  onUpdateOrderAddress,
  onSelfPurchase,
  onGiftToCharacter,
  onRequestProxyPay,
  onSellerIncome,
  onGoToChat,
  gpsLocation,
}) => {
  const [localNavTab, setLocalNavTab] = useState<ShopNavTab>('mall');
  const navTab = controlledNavTab || localNavTab;
  const setNavTab = (next: ShopNavTab) => {
    if (onChangeNavTab) {
      onChangeNavTab(next);
    } else {
      setLocalNavTab(next);
    }
  };
  const [localShopState, setLocalShopState] = useState<MyShopState>(() => loadMyShopState());
  const shopState = controlledShopState || localShopState;
  const [category, setCategory] = useState<'全部' | ShopCategory>('全部');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'latest' | 'hot'>('latest');
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [selectedProduct, setSelectedProduct] = useState<ShopProduct | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState(
    () => addresses.find((a) => a.isDefault)?.id || addresses[0]?.id || ''
  );
  const [paySheetMode, setPaySheetMode] = useState<
    null | { kind: 'self_single' | 'gift' | 'cart'; product?: ShopProduct }
  >(null);
  const [deductToast, setDeductToast] = useState('');
  const [cardSwipeAnim, setCardSwipeAnim] = useState<null | {
    amount: number;
    cardLabel: string;
    itemTitle: string;
    phase: 'waiting' | 'done';
    paidAt: number;
  }>(null);
  const swipeTimerRef = React.useRef<number | null>(null);
  const swipeDoneTimerRef = React.useRef<number | null>(null);
  const [activeStoreName, setActiveStoreName] = useState<string | null>(null);
  const [storeTab, setStoreTab] = useState<'items' | 'chat' | 'reviews'>('items');
  const [storeViewBoost, setStoreViewBoost] = useState<Record<string, number>>({});
  const [storeChatByShop, setStoreChatByShop] = useState<
    Record<
      string,
      Array<{ sender: 'buyer' | 'seller'; text: string; at: number; agreedPrice?: number; productId?: string }>
    >
  >({});
  const [storeChatInput, setStoreChatInput] = useState('');
  const [storeChatProduct, setStoreChatProduct] = useState<ShopProduct | null>(null);
  const [editingAddress, setEditingAddress] = useState(false);
  const [editingTargetId, setEditingTargetId] = useState<string | null>(null);
  const [newRecipient, setNewRecipient] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newDistrict, setNewDistrict] = useState(FICTIONAL_DISTRICT_POOL[0]);
  const [newStreet, setNewStreet] = useState('');

  const [editingOrderTarget, setEditingOrderTarget] = useState<ShopOrder | null>(null);
  const [orderAddrRecipient, setOrderAddrRecipient] = useState('');
  const [orderAddrPhone, setOrderAddrPhone] = useState('');
  const [orderAddrDistrict, setOrderAddrDistrict] = useState('');
  const [orderAddrStreet, setOrderAddrStreet] = useState('');

  React.useEffect(() => {
    return () => {
      if (swipeTimerRef.current) window.clearTimeout(swipeTimerRef.current);
      if (swipeDoneTimerRef.current) window.clearTimeout(swipeDoneTimerRef.current);
    };
  }, []);

  const openStoreModal = (shopName: string, productContext?: ShopProduct, initialTab: 'items' | 'chat' | 'reviews' = 'items') => {
    setStoreViewBoost((prev) => ({ ...prev, [shopName]: (prev[shopName] || 0) + 1 }));
    if (productContext) setStoreChatProduct(productContext);
    setStoreTab(initialTab);
    setActiveStoreName(shopName);
  };

  // Deduplicate products inside a single store by imageUrl and id
  const activeStoreProducts = useMemo(() => {
    if (!activeStoreName) return [];
    const seenImgs = new Set<string>();
    const list: ShopProduct[] = [];
    for (const p of SHOP_CATALOG) {
      if (p.shopName !== activeStoreName) continue;
      if (p.imageUrl && seenImgs.has(p.imageUrl)) continue;
      if (p.imageUrl) seenImgs.add(p.imageUrl);
      list.push(p);
    }
    return list;
  }, [activeStoreName]);

  const activeStoreMetrics = useMemo(() => {
    if (!activeStoreName) {
      return { views: 0, paidBuyers: 0, rating: 4.5, followers: 1200, onlineText: '在线中 · 刚刚活跃', avatarBg: '#EE4D2D' };
    }
    const baseSold = activeStoreProducts.reduce((s, p) => s + p.soldCount, 0);
    const seed = Array.from(activeStoreName).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const views = baseSold * 9 + (seed % 180) + (storeViewBoost[activeStoreName] || 0);
    const paidBuyers = baseSold + (seed % 40);
    const ratingsPool = [4.2, 4.4, 4.6, 4.7, 4.8, 4.3, 4.5, 4.9];
    const rating = ratingsPool[seed % ratingsPool.length];
    const followers = 680 + (seed % 4200);
    const palette = ['#EE4D2D', '#0F766E', '#1D4ED8', '#B45309', '#6D28D9', '#BE123C', '#18181B'];
    const onlineStates = ['在线中 · 刚刚活跃', '在线中 · 通常5分钟内回复', '在线中 · 虾皮优选卖家'];
    return {
      views,
      paidBuyers,
      rating,
      followers,
      onlineText: onlineStates[seed % onlineStates.length],
      avatarBg: palette[seed % palette.length],
    };
  }, [activeStoreName, activeStoreProducts, storeViewBoost]);

  const activeStoreReviews = useMemo(() => {
    if (!activeStoreName) return [];
    const seed = Array.from(activeStoreName).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const reviewSets = [
      [
        { buyer: '林*', stars: 5, text: '店家回复超快，讲了点价也很爽快，包装严实，第3天就收到了！' },
        { buyer: '周**', stars: 4, text: '实物跟图里差不多，物流比预计晚半天，整体还是挺满意的。' },
        { buyer: '张*宇', stars: 3, text: '中规中矩吧，盒子边角压了一点点，不过里面东西没坏。' },
        { buyer: '陈*', stars: 4, text: '性价比可以，客服态度挺礼貌的，会看情况回购。' },
      ],
      [
        { buyer: '沈*琳', stars: 5, text: '颜值真的很高！拆开没有异味，立刻摆在书桌上了。' },
        { buyer: '吴**', stars: 3, text: '尺寸比我想象中小了一圈，买之前记得看清规格说明。' },
        { buyer: '许*', stars: 2, text: '等发货等了两天才揽收，颜色也有一点点偏深，一般般。' },
        { buyer: '郑**', stars: 4, text: '客服主动给了点折扣，整体体验还不错。' },
      ],
      [
        { buyer: '黄*宁', stars: 4, text: '包装扎实，送人也体面，要是有礼袋就更好了。' },
        { buyer: '赵*', stars: 5, text: '买来当小礼物的，对象很喜欢，发货干脆。' },
        { buyer: '刘**', stars: 3, text: '东西好用，但快递放驿站忘了通知，扣两颗星在物流上。' },
        { buyer: '何*', stars: 4, text: '质感对得起这个价格，平常自用挺划算的。' },
      ],
    ];
    return reviewSets[seed % reviewSets.length];
  }, [activeStoreName]);

  const handleSendStoreChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStoreName) return;
    const text = storeChatInput.trim();
    if (!text) return;
    const targetProd = storeChatProduct || activeStoreProducts[0];
    const now = Date.now();
    const buyerMsg = { sender: 'buyer' as const, text, at: now };

    let replyText = `你好呀！本店「${activeStoreName}」下单后 2~4 天内准时送达，欢迎挑选～`;
    let agreedPrice: number | undefined;

    const numMatch = text.match(/(\d+(?:\.\d{1,2})?)/);
    if (targetProd && (/(便宜|讲价|砍价|优惠|少点|能少|包邮|打折|块|元)/.test(text) || numMatch)) {
      const floorPrice = Number((targetProd.price * 0.78).toFixed(2));
      if (numMatch) {
        const offered = Number(parseFloat(numMatch[1]).toFixed(2));
        if (offered >= floorPrice && offered < targetProd.price) {
          agreedPrice = offered;
          replyText = `看你诚心想要，「${targetProd.name}」就按你说的 ¥${offered.toFixed(2)} 给你改价！点下方即可直接拍下，预计 2~4 天送达。`;
        } else if (offered < floorPrice) {
          const counter = Number((targetProd.price * 0.85).toFixed(2));
          agreedPrice = counter;
          replyText = `¥${offered.toFixed(2)} 实在有点亏本啦～最低给你 ¥${counter.toFixed(2)} 包邮发出，2~4 天送达，行的话直接拍哦！`;
        } else {
          agreedPrice = targetProd.price;
          replyText = `没问题，这边给你留好现货了，拍下后预计 2~4 天送到你手上！`;
        }
      } else {
        const discount = Number((targetProd.price * 0.88).toFixed(2));
        agreedPrice = discount;
        replyText = `老顾客优惠！给你把「${targetProd.name}」让利到 ¥${discount.toFixed(2)}，拍下 2~4 天内送到～`;
      }
    } else if (/(发货|几天|多久|送达|快递|物流)/.test(text)) {
      replyText = `现货现发，通常下单后 2~4 天左右送达哦！`;
    } else if (/(质量|正品|色差|尺寸|规格)/.test(text)) {
      replyText = `品质和实物图一致，发货前都会仔细检查包装再寄出，请放心下单。`;
    }

    const sellerMsg = {
      sender: 'seller' as const,
      text: replyText,
      at: now + 300,
      agreedPrice,
      productId: targetProd?.id,
    };

    setStoreChatByShop((prev) => ({
      ...prev,
      [activeStoreName]: [...(prev[activeStoreName] || []), buyerMsg, sellerMsg],
    }));
    setStoreChatInput('');
  };

  const handleUpdateShopState = (updater: (prev: MyShopState) => MyShopState) => {
    if (onUpdateMyShopState) {
      onUpdateMyShopState(updater);
      return;
    }
    setLocalShopState((prev) => {
      const next = updater(prev);
      saveMyShopState(next);
      return next;
    });
  };

  const unreadShopBadge = useMemo(() => {
    const unreadInq = shopState.inquiries.filter((i) => i.unread).length;
    const pendingShip = shopState.orders.filter((o) => o.status === 'to_ship').length;
    return unreadInq + pendingShip;
  }, [shopState.inquiries, shopState.orders]);

  const currentAddress =
    addresses.find((a) => a.id === selectedAddressId) ||
    addresses.find((a) => a.isDefault) ||
    addresses[0];

  const lastHandledJumpSeqRef = React.useRef(0);

  React.useEffect(() => {
    if (addresses.length > 0 && !addresses.some((a) => a.id === selectedAddressId)) {
      const def = addresses.find((a) => a.isDefault) || addresses[0];
      setSelectedAddressId(def.id);
    }
  }, [addresses, selectedAddressId]);

  React.useEffect(() => {
    if (!pendingProductJump || pendingProductJump.seq <= lastHandledJumpSeqRef.current) return;
    lastHandledJumpSeqRef.current = pendingProductJump.seq;

    const rawQ = String(pendingProductJump.query || '').trim().toLowerCase();
    setNavTab('mall');
    setPaySheetMode(null);
    if (!rawQ) return;

    const tokens = rawQ
      .replace(/(我想吃|想吃|想要|想喝|买|带我去|帮我挑|看看|一个|一份|随机)/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const searchTerm = tokens[0] || rawQ;

    const matches = SHOP_CATALOG.filter((p) => {
      const hay = `${p.name} ${p.category} ${p.description} ${p.tagLabel || ''}`.toLowerCase();
      if (hay.includes(searchTerm)) return true;
      if (searchTerm.includes('甜点') || searchTerm.includes('甜品')) {
        return hay.includes('蛋糕') || hay.includes('甜点');
      }
      if (searchTerm.includes('喝') || searchTerm.includes('水') || searchTerm.includes('饮')) {
        return hay.includes('咖啡') || hay.includes('苏打') || hay.includes('茶') || hay.includes('保温杯');
      }
      if (searchTerm.includes('饿') || searchTerm.includes('夜宵') || searchTerm.includes('饭')) {
        return p.category === '零食夜宵';
      }
      return false;
    });

    const pool = matches.length > 0 ? matches : SHOP_CATALOG;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) {
      setCategory(picked.category);
      setQuery('');
      setSelectedProduct(picked);
      setDeductToast(`Load 穿梭为你挑了「${picked.name}」`);
      window.setTimeout(() => setDeductToast(''), 3200);
    }
  }, [pendingProductJump]);

  const featuredProducts = useMemo(
    () => SHOP_CATALOG.filter((p) => p.featured).slice(0, 10),
    []
  );
  const hotProducts = useMemo(
    () => SHOP_CATALOG.filter((p) => p.hot).slice(0, 10),
    []
  );

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const excludeSpotlightIds =
      category === '全部' && !q
        ? new Set([
            ...featuredProducts.map((p) => p.id),
            ...hotProducts.map((p) => p.id),
          ])
        : null;

    const list = SHOP_CATALOG.filter((p) => {
      if (excludeSpotlightIds && excludeSpotlightIds.has(p.id)) return false;
      if (category !== '全部' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.shopName.toLowerCase().includes(q)
      );
    });
    if (sortBy === 'hot') {
      return [...list].sort((a, b) => b.soldCount - a.soldCount);
    }
    return list;
  }, [category, query, sortBy, featuredProducts, hotProducts]);

  const cartItems = useMemo(
    () =>
      cart
        .map((c) => ({
          qty: c.quantity,
          product: SHOP_CATALOG.find((p) => p.id === c.productId),
        }))
        .filter((x): x is { qty: number; product: ShopProduct } => Boolean(x.product)),
    [cart]
  );

  const cartTotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.product.price * item.qty, 0),
    [cartItems]
  );

  const cartTotalCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const showToast = (msg: string) => {
    setDeductToast(msg);
    setTimeout(() => setDeductToast(''), 3200);
  };

  const addToCart = (productId: string) => {
    const existing = cart.find((c) => c.productId === productId);
    if (existing) {
      onUpdateCart(
        cart.map((c) => (c.productId === productId ? { ...c, quantity: c.quantity + 1 } : c))
      );
    } else {
      onUpdateCart([...cart, { productId, quantity: 1 }]);
    }
    showToast('已加入购物车');
  };

  const handleRandomDistrict = () => {
    const idx = Math.floor(Math.random() * FICTIONAL_DISTRICT_POOL.length);
    setNewDistrict(FICTIONAL_DISTRICT_POOL[idx]);
  };

  const handleOpenNewAddress = () => {
    setEditingTargetId(null);
    setNewRecipient('');
    setNewPhone('');
    setNewDistrict(FICTIONAL_DISTRICT_POOL[0]);
    setNewStreet('');
    setEditingAddress(true);
  };

  const handleStartEditAddress = (addr: ShopAddress) => {
    setEditingTargetId(addr.id);
    setNewRecipient(addr.recipient);
    setNewPhone(addr.phone);
    setNewDistrict(addr.districtName);
    setNewStreet(addr.streetDetail);
    setEditingAddress(true);
  };

  const handleSaveNewAddress = () => {
    if (!newRecipient.trim() || !newStreet.trim()) return;
    if (editingTargetId) {
      const updated = addresses.map((a) =>
        a.id === editingTargetId
          ? {
              ...a,
              recipient: newRecipient.trim(),
              phone: newPhone.trim() || a.phone,
              districtName: newDistrict.trim() || a.districtName,
              streetDetail: newStreet.trim(),
              isManualOverride: true,
            }
          : a
      );
      onUpdateAddresses(updated);
      setSelectedAddressId(editingTargetId);
      setEditingTargetId(null);
      setEditingAddress(false);
      setNewRecipient('');
      setNewPhone('');
      setNewStreet('');
      showToast('收货地址已修改');
      return;
    }

    const addr: ShopAddress = {
      id: `addr_${Date.now()}`,
      recipient: newRecipient.trim(),
      phone: newPhone.trim() || '139****' + String(Math.floor(1000 + Math.random() * 9000)),
      districtName: newDistrict.trim() || FICTIONAL_DISTRICT_POOL[0],
      streetDetail: newStreet.trim(),
      mapSeed: Math.floor(Math.random() * 900) + 100,
      isManualOverride: true,
    };
    onUpdateAddresses([addr, ...addresses]);
    setSelectedAddressId(addr.id);
    setEditingTargetId(null);
    setEditingAddress(false);
    setNewRecipient('');
    setNewPhone('');
    setNewStreet('');
    showToast('已保存新收货地址');
  };

  const handleSelectActiveAddress = (addrId: string) => {
    setSelectedAddressId(addrId);
    const picked = addresses.find((a) => a.id === addrId);
    if (picked && addresses[0]?.id !== addrId) {
      onUpdateAddresses([picked, ...addresses.filter((a) => a.id !== addrId)]);
    }
  };

  const handleSetDefaultAddress = (addrId: string) => {
    const picked = addresses.find((a) => a.id === addrId);
    if (!picked) return;
    const updated = [
      { ...picked, isDefault: true, isManualOverride: true },
      ...addresses
        .filter((a) => a.id !== addrId)
        .map((a) => ({ ...a, isDefault: false })),
    ];
    onUpdateAddresses(updated);
    setSelectedAddressId(addrId);
    showToast(`已将「${picked.districtName}」设为预设收货地址`);
  };

  const handleStartEditOrderAddress = (ord: ShopOrder) => {
    setEditingOrderTarget(ord);
    setOrderAddrRecipient(ord.address.recipient);
    setOrderAddrPhone(ord.address.phone);
    setOrderAddrDistrict(ord.address.districtName);
    setOrderAddrStreet(ord.address.streetDetail);
  };

  const handleSaveOrderAddress = (customAddr?: ShopAddress) => {
    if (!editingOrderTarget) return;
    const nextAddress: ShopAddress = customAddr || {
      ...editingOrderTarget.address,
      recipient: orderAddrRecipient.trim() || editingOrderTarget.address.recipient,
      phone: orderAddrPhone.trim() || editingOrderTarget.address.phone,
      districtName: orderAddrDistrict.trim() || editingOrderTarget.address.districtName,
      streetDetail: orderAddrStreet.trim() || editingOrderTarget.address.streetDetail,
      isManualOverride: true,
    };
    onUpdateOrderAddress?.(editingOrderTarget.id, nextAddress);
    setEditingOrderTarget(null);
    showToast('订单收货地址已更新');
  };

  const handleDeleteAddress = (addrId: string) => {
    if (addresses.length <= 1) {
      showToast('至少保留一个默认收货地址');
      return;
    }
    const next = addresses.filter((a) => a.id !== addrId);
    onUpdateAddresses(next);
    if (selectedAddressId === addrId && next[0]) {
      setSelectedAddressId(next[0].id);
    }
    if (editingTargetId === addrId) {
      setEditingAddress(false);
      setEditingTargetId(null);
    }
    showToast('已删除该收货地址');
  };

  const handleTopBack = () => {
    if (paySheetMode) {
      setPaySheetMode(null);
      return;
    }
    if (selectedProduct) {
      setSelectedProduct(null);
      return;
    }
    if (editingAddress) {
      setEditingAddress(false);
      setEditingTargetId(null);
      return;
    }
    if (navTab !== 'mall') {
      setNavTab('mall');
      return;
    }
    onBack();
  };

  return (
    <div className="flex-1 flex flex-col bg-[#F7F8FA] text-zinc-900 overflow-hidden relative">
      <AppHeader
        timeText={timeText}
        title={
          navTab === 'cart'
            ? '购物车'
            : navTab === 'orders'
            ? '地址与订单'
            : navTab === 'my_shop'
            ? '我的小铺'
            : navTab === 'messages'
            ? '讯息'
            : navTab === 'mine'
            ? '买家主页'
            : '商城'
        }
        backLabel="返回"
        onBack={handleTopBack}
        rightSlot={
          <button
            type="button"
            aria-label={`打开购物车，当前 ${cartTotalCount} 件商品`}
            onClick={() => setNavTab('cart')}
            className={`relative min-w-[44px] min-h-[44px] px-2 flex items-center justify-center rounded-xl transition-colors ${
              navTab === 'cart'
                ? 'bg-rose-50 text-rose-600'
                : 'text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            <ShoppingCart className="w-5 h-5" />
            {cartTotalCount > 0 && (
              <span className="absolute top-1.5 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold tabular-nums flex items-center justify-center leading-none">
                {cartTotalCount > 99 ? '99+' : cartTotalCount}
              </span>
            )}
          </button>
        }
      />

      {deductToast && (
        <div className="mx-3 mt-2 px-3.5 py-2.5 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-xs font-bold flex items-center justify-between gap-2 shadow-md z-30 shrink-0">
          <span className="flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            {deductToast}
          </span>
          <button
            type="button"
            onClick={() => setDeductToast('')}
            className="text-white/70 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {navTab === 'mall' && (
        <>
          {/* Category Tabs */}
          <div className="bg-white border-b border-zinc-200 px-3 pt-2 pb-1.5 overflow-x-auto flex items-center gap-4 shrink-0">
            {SHOP_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setVisibleLimit(40);
                }}
                className={`pb-1.5 text-xs font-bold whitespace-nowrap border-b-2 transition-colors shrink-0 ${
                  category === cat
                    ? 'text-zinc-900 border-zinc-900'
                    : 'text-zinc-400 border-transparent hover:text-zinc-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="bg-white px-3 py-2 border-b border-zinc-100 shrink-0">
            <div className="flex items-center gap-2 bg-zinc-100 border border-zinc-200 rounded-xl px-3 py-1.5">
              <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜点想买的东西…"
                className="flex-1 bg-transparent text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 phone-scroll pb-4 bg-[#F7F8FA]">
            {category === '全部' && !query.trim() && (
              <>
                {/* 特色小铺街区 · 点击直接进店逛逛 */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-sm font-extrabold text-zinc-900">精选小铺</h2>
                    <span className="text-[11px] text-zinc-400">
                      共 {Array.from(new Set(SHOP_CATALOG.map((p) => p.shopName))).length} 家店
                    </span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {Array.from(new Set(SHOP_CATALOG.map((p) => p.shopName))).map((sName) => {
                      const items = SHOP_CATALOG.filter((p) => p.shopName === sName);
                      const cover = items[0];
                      return (
                        <button
                          key={`shop_chip_${sName}`}
                          type="button"
                          onClick={() => openStoreModal(sName, cover, 'items')}
                          className="w-[104px] shrink-0 bg-white rounded-2xl border border-zinc-200 p-2 text-left shadow-xs hover:border-zinc-400 transition-colors flex flex-col gap-1.5"
                        >
                          {cover && (
                            <img
                              src={cover.imageUrl}
                              alt={sName}
                              className="w-full h-16 rounded-xl object-cover border border-zinc-100 bg-zinc-50"
                            />
                          )}
                          <div className="text-[11px] font-extrabold text-zinc-900 truncate">
                            {sName}
                          </div>
                          <div className="text-[9.5px] text-zinc-400 truncate">
                            {items.length} 件商品
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-sm font-extrabold text-zinc-900">官方精选</h2>
                    <span className="text-[11px] text-zinc-400">日常好物</span>
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {featuredProducts.map((p) => (
                      <button
                        key={`feat_${p.id}`}
                        type="button"
                        onClick={() => setSelectedProduct(p)}
                        className="group w-[132px] shrink-0 bg-white rounded-2xl border border-zinc-200 overflow-hidden text-left shadow-xs"
                      >
                        <ProductPhoto
                          imageUrl={p.imageUrl}
                          alt={p.name}
                          productId={p.id}
                          shape={p.shape}
                          tagLabel={p.tagLabel}
                          accentColor={p.accentColor}
                          bgTint={p.bgTint}
                          className="w-full aspect-square"
                        />
                        <div className="p-2.5 space-y-1">
                          <div className="text-xs font-bold text-zinc-900 truncate">
                            {p.name}
                          </div>
                          <div className="text-[10px] text-zinc-400 tabular-nums">
                            已售 {p.soldCount}
                          </div>
                          <div className="text-xs font-extrabold text-zinc-900 tabular-nums">
                            ¥{p.price.toFixed(2)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-sm font-extrabold text-zinc-900">热门好物</h2>
                    <span className="text-[11px] text-zinc-400">支持代付 / 送礼</span>
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {hotProducts.map((p) => (
                      <button
                        key={`hot_${p.id}`}
                        type="button"
                        onClick={() => setSelectedProduct(p)}
                        className="group w-[132px] shrink-0 bg-white rounded-2xl border border-zinc-200 overflow-hidden text-left shadow-xs"
                      >
                        <ProductPhoto
                          imageUrl={p.imageUrl}
                          alt={p.name}
                          productId={p.id}
                          shape={p.shape}
                          tagLabel={p.tagLabel}
                          accentColor={p.accentColor}
                          bgTint={p.bgTint}
                          className="w-full aspect-square"
                        />
                        <div className="p-2.5 space-y-1">
                          <div className="text-xs font-bold text-zinc-900 truncate">
                            {p.name}
                          </div>
                          <div className="text-[10px] text-zinc-400 truncate">{p.shopName}</div>
                          <div className="text-xs font-extrabold text-zinc-900 tabular-nums">
                            ¥{p.price.toFixed(2)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="text-sm font-extrabold text-zinc-900">
                  {category === '全部' ? '全部商品' : category} ({filteredProducts.length})
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSortBy('latest')}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      sortBy === 'latest'
                        ? 'bg-zinc-900 text-white'
                        : 'text-zinc-500 hover:text-zinc-800'
                    }`}
                  >
                    最新
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortBy('hot')}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      sortBy === 'hot'
                        ? 'bg-zinc-900 text-white'
                        : 'text-zinc-500 hover:text-zinc-800'
                    }`}
                  >
                    最热
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {filteredProducts.slice(0, visibleLimit).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProduct(p)}
                    className="group bg-white rounded-2xl border border-zinc-200 overflow-hidden text-left shadow-xs hover:border-zinc-400 transition-colors flex flex-col"
                  >
                    <ProductPhoto
                      imageUrl={p.imageUrl}
                      alt={p.name}
                      productId={p.id}
                      shape={p.shape}
                      tagLabel={p.tagLabel}
                      accentColor={p.accentColor}
                      bgTint={p.bgTint}
                      className="w-full aspect-square"
                    />
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                      <div>
                        <div className="text-xs font-bold text-zinc-900 line-clamp-2 leading-snug">
                          {p.name}
                        </div>
                        <div className="text-[10px] text-zinc-400 mt-1 truncate">
                          {p.category} · {p.shopName}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="text-sm font-extrabold text-zinc-900 tabular-nums">
                          ¥{p.price.toFixed(2)}
                        </span>
                        <span className="text-[10px] text-zinc-400 tabular-nums">
                          售{p.soldCount}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {visibleLimit < filteredProducts.length && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 60)}
                  className="w-full h-10 rounded-xl bg-white border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50"
                >
                  加载更多商品（剩余 {filteredProducts.length - visibleLimit} 件）
                </button>
              )}
            </section>
          </div>
        </>
      )}

      {navTab === 'orders' && (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3 phone-scroll bg-[#F7F8FA]">
          <div className="bg-white border border-zinc-200 rounded-2xl p-3.5 space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-zinc-500" />
                收货地址 ({addresses.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  if (editingAddress) {
                    setEditingAddress(false);
                    setEditingTargetId(null);
                  } else {
                    handleOpenNewAddress();
                  }
                }}
                className="text-xs font-bold text-zinc-700 underline underline-offset-2"
              >
                {editingAddress ? '取消' : '新增地址'}
              </button>
            </div>

            {editingAddress && (
              <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-xl space-y-2">
                <div className="text-[11px] font-bold text-zinc-600">
                  {editingTargetId ? '修改收货地址' : '新增收货地址'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={newRecipient}
                    onChange={(e) => setNewRecipient(e.target.value)}
                    placeholder="收件人称呼（如：我 / Load）"
                    className="w-full px-3 py-2 text-xs bg-white border border-zinc-300 rounded-lg text-zinc-900 placeholder:text-zinc-400"
                  />
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="联系电话（选填）"
                    className="w-full px-3 py-2 text-xs bg-white border border-zinc-300 rounded-lg text-zinc-900 placeholder:text-zinc-400"
                  />
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newDistrict}
                    onChange={(e) => setNewDistrict(e.target.value)}
                    placeholder="城市/片区/路名"
                    className="flex-1 px-3 py-2 text-xs bg-white border border-zinc-300 rounded-lg text-zinc-900"
                  />
                  <button
                    type="button"
                    onClick={handleRandomDistrict}
                    className="px-2.5 rounded-lg bg-white border border-zinc-300 text-xs text-zinc-700 flex items-center gap-1 shrink-0 hover:bg-zinc-100"
                  >
                    <Shuffle className="w-3 h-3" />
                    随机
                  </button>
                </div>
                <input
                  type="text"
                  value={newStreet}
                  onChange={(e) => setNewStreet(e.target.value)}
                  placeholder="详细街道与门牌号（如：7栋 302室）"
                  className="w-full px-3 py-2 text-xs bg-white border border-zinc-300 rounded-lg text-zinc-900 placeholder:text-zinc-400"
                />
                <button
                  type="button"
                  onClick={handleSaveNewAddress}
                  className="w-full h-9 rounded-lg bg-zinc-900 text-white text-xs font-extrabold"
                >
                  {editingTargetId ? '保存修改' : '保存收货地址'}
                </button>
              </div>
            )}

            {addresses.map((addr) => {
              const isCurrent = currentAddress?.id === addr.id;
              return (
                <div
                  key={addr.id}
                  onClick={() => handleSelectActiveAddress(addr.id)}
                  className={`p-3 rounded-xl border space-y-2 cursor-pointer transition-colors ${
                    isCurrent
                      ? 'border-zinc-900 bg-zinc-50'
                      : 'border-zinc-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-bold text-zinc-900 flex items-center gap-1.5 min-w-0 truncate">
                      <span className="truncate">
                        {addr.recipient} · {addr.phone}
                      </span>
                      {addr.isDefault && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                          预设
                        </span>
                      )}
                      {addr.id === 'addr_gps_sync' && !addr.isManualOverride && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-600 border border-sky-200 text-[10px] font-bold shrink-0">
                          定位同步
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSetDefaultAddress(addr.id);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold transition-colors ${
                          addr.isDefault
                            ? 'bg-emerald-600 text-white'
                            : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700'
                        }`}
                      >
                        {addr.isDefault ? '已设预设' : '设为预设'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStartEditAddress(addr);
                        }}
                        className="px-2 py-0.5 rounded-md bg-zinc-100 hover:bg-zinc-200 text-[10.5px] font-bold text-zinc-700 inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>修改</span>
                      </button>
                      {addresses.length > 1 && (
                        <button
                          type="button"
                          aria-label="删除地址"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteAddress(addr.id);
                          }}
                          className="p-1 text-zinc-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[11.5px] text-zinc-600 leading-snug break-words">
                    收货地址：{addr.districtName} {addr.streetDetail}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-zinc-500 px-1">
              订单记录 ({orders.length})
            </h3>
            {orders.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-2xl p-6 text-center text-xs text-zinc-400">
                暂无下单记录，去商城挑点东西吧
              </div>
            ) : (
              orders.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border border-zinc-200 rounded-2xl p-3.5 space-y-2 shadow-xs"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-zinc-900 flex items-center gap-1">
                      <PackageCheck className="w-3.5 h-3.5 text-emerald-500" />
                      {ord.mode === 'char_gift_to_user'
                        ? `${activeCharacter.name} 从商城买给你的礼物`
                        : ord.mode === 'gift_for_char'
                        ? `送给 ${activeCharacter.name}`
                        : ord.mode === 'char_pay'
                        ? `请 ${activeCharacter.name} 代付`
                        : '商城订单'}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {ord.status === 'paid_by_char'
                        ? `${activeCharacter.name} 已代付`
                        : ord.status === 'waiting_char_pay'
                        ? '待对方回复确认'
                        : '已扣款 · 备货中'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs text-zinc-900 font-bold truncate">
                      {ord.productName} × {ord.quantity}
                    </div>
                    <span className="text-xs font-extrabold text-zinc-900 tabular-nums shrink-0">
                      ¥{(ord.price * ord.quantity).toFixed(2)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-2.5 py-2 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
                      <div className="font-bold text-zinc-800 truncate">
                        收货人：{ord.address.recipient} · {ord.address.phone}
                      </div>
                      <div className="text-zinc-500 break-words leading-snug">
                        收货地址：{ord.address.districtName} {ord.address.streetDetail}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStartEditOrderAddress(ord)}
                      className="px-2 py-1 rounded-lg bg-white hover:bg-zinc-100 border border-zinc-200 text-[10.5px] font-bold text-zinc-700 inline-flex items-center gap-1 shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>改地址</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {navTab === 'cart' && (
        <div className="flex-1 flex flex-col overflow-hidden bg-[#F7F8FA]">
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5 phone-scroll">
            {cartItems.length === 0 ? (
              <div className="bg-white border border-zinc-200 rounded-2xl p-8 text-center text-xs text-zinc-400">
                购物车还是空的，去商城逛逛吧
              </div>
            ) : (
              cartItems.map(({ product, qty }) => (
                <div
                  key={product.id}
                  className="bg-white border border-zinc-200 rounded-2xl p-3 flex items-center gap-3 shadow-xs"
                >
                  <ProductPhoto
                    imageUrl={product.imageUrl}
                    alt={product.name}
                    productId={product.id}
                    shape={product.shape}
                    tagLabel={product.tagLabel}
                    accentColor={product.accentColor}
                    bgTint={product.bgTint}
                    className="w-16 h-16 rounded-xl shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-zinc-900 truncate">
                      {product.name}
                    </div>
                    <div className="text-xs font-extrabold text-zinc-600 tabular-nums mt-1">
                      ¥{product.price.toFixed(2)} × {qty}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="移出购物车"
                    onClick={() =>
                      onUpdateCart(cart.filter((c) => c.productId !== product.id))
                    }
                    className="p-2 text-zinc-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          {cartItems.length > 0 && (
            <div className="bg-white border-t border-zinc-200 p-3 flex items-center justify-between gap-3 shrink-0">
              <div>
                <div className="text-[11px] text-zinc-400">虚拟合计</div>
                <div className="text-base font-extrabold text-zinc-900 tabular-nums">
                  ¥{cartTotal.toFixed(2)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaySheetMode({ kind: 'cart' })}
                className="h-10 px-5 rounded-full bg-zinc-900 text-white text-xs font-extrabold"
              >
                去付款 ({cartItems.length})
              </button>
            </div>
          )}
        </div>
      )}

      {navTab === 'my_shop' && (
        <MyShopView
          shopState={shopState}
          gpsLocation={gpsLocation}
          defaultAddress={currentAddress}
          onUpdateShopState={handleUpdateShopState}
          onSellerIncome={(amount, title, subtitle) => {
            onSellerIncome?.(amount, title, subtitle);
          }}
          onShowToast={showToast}
        />
      )}

      {navTab === 'messages' && (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5 phone-scroll bg-[#F7F8FA]">
          {/* Active Store Conversations */}
          {Object.keys(storeChatByShop).length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-zinc-500 px-1">近期店家讯息</div>
              {Object.entries(storeChatByShop).map(([sName, msgs]) => {
                const last = msgs[msgs.length - 1];
                return (
                  <button
                    key={sName}
                    type="button"
                    onClick={() => openStoreModal(sName, undefined, 'chat')}
                    className="w-full bg-white border border-zinc-200 rounded-2xl p-3 flex items-center gap-3 text-left hover:border-zinc-400 transition-colors shadow-2xs"
                  >
                    <div className="w-11 h-11 rounded-full bg-[#EE4D2D] text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                      {sName.slice(0, 1)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-zinc-900 truncate">{sName}</span>
                        <span className="text-[10px] text-emerald-600 font-bold shrink-0">在线中</span>
                      </div>
                      <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                        {last?.text || '点击继续咨询店家'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* My Shop Buyer Messages shortcut */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-3.5 space-y-2 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-zinc-900">我的小铺 · 买家讯息</span>
              <button
                type="button"
                onClick={() => setNavTab('my_shop')}
                className="text-[11px] font-bold text-[#EE4D2D]"
              >
                去查看 ({shopState.inquiries.length})
              </button>
            </div>
            {shopState.inquiries.length === 0 ? (
              <p className="text-[11px] text-zinc-400">暂无买家私信，去「我的小铺」上架商品就会收到买家讯息。</p>
            ) : (
              shopState.inquiries.slice(0, 3).map((inq) => (
                <button
                  key={inq.id}
                  type="button"
                  onClick={() => setNavTab('my_shop')}
                  className="w-full rounded-xl bg-zinc-50 border border-zinc-200/70 px-3 py-2 text-left flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-bold text-zinc-900 truncate">{inq.buyerAlias}</div>
                    <div className="text-[10.5px] text-zinc-500 truncate">
                      {inq.messages[inq.messages.length - 1]?.text || inq.productTitle}
                    </div>
                  </div>
                  {inq.unread && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                </button>
              ))
            )}
          </div>

          {/* Recommended Shopee-style stores to chat directly */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold text-zinc-500 px-1">推荐商家小铺 · 点击发起讯息</div>
            {Array.from(new Set(SHOP_CATALOG.map((p) => p.shopName)))
              .map((sName) => {
                const sample = SHOP_CATALOG.find((p) => p.shopName === sName);
                const seed = Array.from(sName).reduce((acc, c) => acc + c.charCodeAt(0), 0);
                const palette = ['#EE4D2D', '#0F766E', '#1D4ED8', '#B45309', '#6D28D9', '#BE123C'];
                return (
                  <button
                    key={sName}
                    type="button"
                    onClick={() => openStoreModal(sName, sample, 'chat')}
                    className="w-full bg-white border border-zinc-200 rounded-2xl p-3 flex items-center gap-3 text-left hover:border-zinc-400 transition-colors shadow-2xs"
                  >
                    <div
                      style={{ backgroundColor: palette[seed % palette.length] }}
                      className="w-10 h-10 rounded-full text-white font-extrabold text-sm flex items-center justify-center shrink-0"
                    >
                      {sName.slice(0, 1)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-zinc-900 truncate">{sName}</span>
                        <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-emerald-600 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          在线
                        </span>
                      </div>
                      <div className="text-[10.5px] text-zinc-500 truncate mt-0.5">
                        热卖中：{sample?.name || '店内精选好物'}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-100 text-[10.5px] font-bold text-zinc-700 shrink-0">
                      讯息
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {navTab === 'mine' && (
        <BuyerProfileView
          orders={orders}
          sellerOrders={shopState.orders}
          addresses={addresses}
          profile={buyerProfile}
          orderExtras={buyerOrderExtras}
          reviews={buyerReviews}
          onUpdateProfile={onUpdateBuyerProfile}
          onUpdateOrderExtras={onUpdateBuyerOrderExtras}
          onUpdateOrderAddress={onUpdateOrderAddress}
          onUpdateReviews={onUpdateBuyerReviews}
          onGoToMyShop={() => setNavTab('my_shop')}
          onShowToast={showToast}
        />
      )}

      {/* Bottom Tab Bar (底栏：商城 | 地址与单 | 我的小铺 | 讯息 | 买家主页) */}
      <div className="bg-white border-t border-zinc-200 grid grid-cols-5 h-14 shrink-0">
        {[
          { id: 'mall' as const, label: '商城', icon: <ShoppingBag className="w-4 h-4" />, badge: 0 },
          { id: 'orders' as const, label: '地址与单', icon: <MapPin className="w-4 h-4" />, badge: 0 },
          {
            id: 'my_shop' as const,
            label: '我的小铺',
            icon: <Store className="w-4 h-4" />,
            badge: unreadShopBadge,
          },
          {
            id: 'messages' as const,
            label: '讯息',
            icon: <MessageSquare className="w-4 h-4" />,
            badge: Object.keys(storeChatByShop).length,
          },
          { id: 'mine' as const, label: '买家主页', icon: <User className="w-4 h-4" />, badge: 0 },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setNavTab(tab.id)}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold transition-colors ${
              navTab === tab.id ? 'text-zinc-900' : 'text-zinc-400 hover:text-zinc-700'
            }`}
          >
            <span className="relative">
              {tab.icon}
              {tab.badge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center leading-none">
                  {tab.badge > 9 ? '9+' : tab.badge}
                </span>
              )}
            </span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Product Detail Bottom Sheet */}
      {selectedProduct && currentAddress && (
        <div
          className="absolute inset-0 z-30 bg-black/45 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[88%] bg-white border-t border-zinc-200 rounded-t-[28px] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="overflow-y-auto p-4 space-y-3.5 phone-scroll">
              <div className="relative rounded-2xl overflow-hidden border border-zinc-200">
                <ProductPhoto
                  imageUrl={selectedProduct.imageUrl}
                  alt={selectedProduct.name}
                  productId={selectedProduct.id}
                  shape={selectedProduct.shape}
                  tagLabel={selectedProduct.tagLabel}
                  accentColor={selectedProduct.accentColor}
                  bgTint={selectedProduct.bgTint}
                  className="w-full aspect-square"
                />
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-extrabold text-zinc-900 tabular-nums">
                      ¥{selectedProduct.price.toFixed(2)}
                    </span>
                    <span className="text-[11px] font-bold text-zinc-400">
                      明码标价 · 虚拟免运费
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400">
                    已售 {selectedProduct.soldCount}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 mt-1.5">
                  <span className="text-[11px] text-zinc-500">
                    {selectedProduct.category} · {selectedProduct.shopName}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const prod = selectedProduct;
                        setSelectedProduct(null);
                        openStoreModal(prod.shopName, prod, 'chat');
                      }}
                      className="px-2 py-0.5 rounded-lg bg-[#FFF2EE] hover:bg-[#FFE3DB] border border-[#EE4D2D]/30 text-[10.5px] font-bold text-[#EE4D2D] inline-flex items-center gap-1 shrink-0"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>讯息</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const prod = selectedProduct;
                        setSelectedProduct(null);
                        openStoreModal(prod.shopName, prod, 'items');
                      }}
                      className="px-2 py-0.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-[10.5px] font-bold text-zinc-800 inline-flex items-center gap-1 shrink-0"
                    >
                      <Store className="w-3 h-3" />
                      <span>进店逛逛</span>
                    </button>
                  </div>
                </div>
                <h3 className="text-base font-extrabold text-zinc-900 mt-1">
                  {selectedProduct.name}
                </h3>
                <p className="text-xs text-zinc-600 leading-relaxed mt-1">
                  {selectedProduct.description}
                </p>
              </div>

              <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-zinc-800 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-zinc-500" />
                    收货地址
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        handleStartEditAddress(currentAddress);
                        setSelectedProduct(null);
                        setNavTab('orders');
                      }}
                      className="text-zinc-600 font-semibold underline underline-offset-2"
                    >
                      修改当前地址
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProduct(null);
                        setNavTab('orders');
                      }}
                      className="text-zinc-500 underline underline-offset-2"
                    >
                      切换/新增
                    </button>
                  </div>
                </div>
                <ShippingAddressCard
                  recipient={currentAddress.recipient}
                  phone={currentAddress.phone}
                  districtName={currentAddress.districtName}
                  streetDetail={currentAddress.streetDetail}
                  isGpsSynced={currentAddress.id === 'addr_gps_sync' && !currentAddress.isManualOverride}
                  compact
                />
                {addresses.length > 1 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                    {addresses.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => handleSelectActiveAddress(a.id)}
                        className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                          a.id === currentAddress.id
                            ? 'bg-zinc-900 text-white border-zinc-900'
                            : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                        }`}
                      >
                        {a.recipient} · {a.districtName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 border-t border-zinc-200 bg-white space-y-2 shrink-0">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPaySheetMode({ kind: 'gift', product: selectedProduct });
                    setSelectedProduct(null);
                  }}
                  className="h-10 rounded-xl border border-zinc-300 text-zinc-800 text-xs font-bold flex items-center justify-center gap-1 hover:bg-zinc-50"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>帮 {activeCharacter.name} 买</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRequestProxyPay(selectedProduct, currentAddress);
                    showToast(`已向 ${activeCharacter.name} 发送代付请求`);
                    setSelectedProduct(null);
                    onGoToChat();
                  }}
                  className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1"
                >
                  <HandCoins className="w-3.5 h-3.5" />
                  <span>请 {activeCharacter.name} 代付</span>
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => addToCart(selectedProduct.id)}
                  className="col-span-1 h-10 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-zinc-800 text-xs font-bold flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>加购</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaySheetMode({ kind: 'self_single', product: selectedProduct });
                    setSelectedProduct(null);
                  }}
                  className="col-span-2 h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold"
                >
                  立即购买（¥{selectedProduct.price.toFixed(2)}）
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {paySheetMode && currentAddress && (
        <PaymentTicketModal
          mode="transfer"
          recipientName={
            paySheetMode.kind === 'gift'
              ? `送给 ${activeCharacter.name} · 虚拟商城`
              : '虚拟商城订单'
          }
          balance={walletBalance}
          familyCardBound={Boolean(familyCard?.bound)}
          familyCardRemaining={
            familyCard
              ? Math.max(0, familyCard.monthlyLimit - familyCard.monthlySpent)
              : 0
          }
          familyCardOwnerName={activeCharacter.nickname || activeCharacter.name}
          initialAmount={
            paySheetMode.kind === 'cart'
              ? cartTotal
              : paySheetMode.product?.price || 0
          }
          initialNote={
            paySheetMode.kind === 'cart'
              ? `商城结算 ${cartItems.length} 件商品`
              : paySheetMode.product?.name || '商品购买'
          }
          skipAmountStep
          onClose={() => setPaySheetMode(null)}
          onConfirm={(_payload, usedFamilyCard) => {
            const snapshotMode = paySheetMode;
            const snapshotAddr = currentAddress;
            const snapshotCart = [...cartItems];
            const snapshotCartTotal = cartTotal;
            const amount =
              snapshotMode.kind === 'cart'
                ? snapshotCartTotal
                : snapshotMode.product?.price || 0;
            const itemTitle =
              snapshotMode.kind === 'cart'
                ? `购物车 ${snapshotCart.length} 件商品`
                : snapshotMode.product?.name || '商城好物';
            const cardLabel = usedFamilyCard
              ? `${activeCharacter.name} 的亲属卡`
              : '我的银行卡 / 钱包';
            const payViaLabel = usedFamilyCard
              ? `${activeCharacter.name} 的亲属卡已买单`
              : '已从钱包扣款';

            setPaySheetMode(null);
            if (swipeTimerRef.current) window.clearTimeout(swipeTimerRef.current);
            if (swipeDoneTimerRef.current) window.clearTimeout(swipeDoneTimerRef.current);

            playCardTapWaitTone();
            setCardSwipeAnim({ amount, cardLabel, itemTitle, phase: 'waiting', paidAt: Date.now() });

            swipeTimerRef.current = window.setTimeout(() => {
              playPaymentSuccessChime();
              setCardSwipeAnim((prev) => (prev ? { ...prev, phase: 'done', paidAt: Date.now() } : null));
              const etaDays = 2 + Math.floor(Math.random() * 3);
              if (snapshotMode.kind === 'cart') {
                onSelfPurchase(snapshotCart, snapshotAddr, usedFamilyCard);
                showToast(`${payViaLabel} ¥${snapshotCartTotal.toFixed(2)}，预计 ${etaDays} 天内送达 ${snapshotAddr.districtName}`);
                onUpdateCart([]);
              } else if (snapshotMode.kind === 'self_single' && snapshotMode.product) {
                onSelfPurchase([{ product: snapshotMode.product, qty: 1 }], snapshotAddr, usedFamilyCard);
                showToast(
                  `${payViaLabel} ¥${snapshotMode.product.price.toFixed(2)}，预计 ${etaDays} 天内送达 ${snapshotAddr.districtName}`
                );
              } else if (snapshotMode.kind === 'gift' && snapshotMode.product) {
                onGiftToCharacter(snapshotMode.product, snapshotAddr, usedFamilyCard);
                showToast(
                  `${payViaLabel} ¥${snapshotMode.product.price.toFixed(2)}，礼物已发到微信对话`
                );
              }
            }, 2200);
          }}
        />
      )}

      {/* Shopee-Style Store Detail Modal (头像 / 店铺名 / 在线状态 / 混合星级口碑 / 零重复商品图) */}
      {activeStoreName && currentAddress && (
        <div
          onClick={() => setActiveStoreName(null)}
          className="absolute inset-0 z-40 bg-black/50 backdrop-blur-xs flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-[88%] bg-white rounded-t-[28px] border-t border-zinc-200 flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Shopee Store Banner Header */}
            <div className="px-4 py-3.5 bg-gradient-to-r from-[#EE4D2D] to-[#FF6533] text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    style={{ backgroundColor: activeStoreMetrics.avatarBg }}
                    className="relative w-12 h-12 rounded-full border-2 border-white/85 text-white font-black text-lg flex items-center justify-center shrink-0 shadow-md"
                  >
                    <span>{activeStoreName.slice(0, 1)}</span>
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-white text-[#EE4D2D] text-[9px] font-black tracking-wide shrink-0">
                        优选
                      </span>
                      <h3 className="text-sm font-extrabold text-white truncate">{activeStoreName}</h3>
                    </div>
                    <div className="text-[10.5px] text-white/90 flex items-center gap-1.5 mt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 inline-block" />
                      <span className="truncate">{activeStoreMetrics.onlineText}</span>
                    </div>
                    <div className="text-[10px] text-white/85 flex items-center gap-2 mt-0.5 tabular-nums">
                      <span>★ {activeStoreMetrics.rating}</span>
                      <span>· 粉丝 {activeStoreMetrics.followers}</span>
                      <span>· 已售 {activeStoreMetrics.paidBuyers}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStoreName(null)}
                  className="p-1.5 rounded-full bg-black/20 hover:bg-black/30 text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-3 pt-2 pb-1.5 grid grid-cols-3 gap-1.5 border-b border-zinc-100 shrink-0 bg-white">
              {[
                { id: 'items' as const, label: `店铺商品 (${activeStoreProducts.length})` },
                { id: 'chat' as const, label: '讯息' },
                { id: 'reviews' as const, label: '评价口碑' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStoreTab(st.id)}
                  className={`py-1.5 rounded-xl text-[11px] font-bold transition-colors ${
                    storeTab === st.id ? 'bg-[#EE4D2D] text-white' : 'bg-zinc-100 text-zinc-600'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {storeTab === 'items' && (
              <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 gap-2.5 phone-scroll bg-[#F7F8FA]">
                {activeStoreProducts.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveStoreName(null);
                      setSelectedProduct(item);
                    }}
                    className="bg-white border border-zinc-200 rounded-2xl overflow-hidden text-left hover:border-[#EE4D2D]/60 transition-colors flex flex-col shadow-2xs"
                  >
                    <ProductPhoto
                      imageUrl={item.imageUrl}
                      alt={item.name}
                      productId={item.id}
                      shape={item.shape}
                      tagLabel={item.tagLabel}
                      accentColor={item.accentColor}
                      bgTint={item.bgTint}
                      className="w-full aspect-square"
                    />
                    <div className="p-2 flex-1 flex flex-col justify-between">
                      <div className="text-[11.5px] font-bold text-zinc-900 line-clamp-2">{item.name}</div>
                      <div className="flex items-baseline justify-between mt-1">
                        <span className="text-xs font-extrabold text-[#EE4D2D] tabular-nums">
                          ¥{item.price.toFixed(2)}
                        </span>
                        <span className="text-[9.5px] text-zinc-400">已售 {item.soldCount}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {storeTab === 'chat' && (
              <div className="flex-1 flex flex-col overflow-hidden bg-[#F7F8FA]">
                <div className="px-3 py-2 bg-white border-b border-zinc-100 flex items-center justify-between text-[11px] text-zinc-500">
                  <span className="truncate">
                    当前咨询：{(storeChatProduct || activeStoreProducts[0])?.name}（原价 ¥
                    {(storeChatProduct || activeStoreProducts[0])?.price.toFixed(2)}）
                  </span>
                  <span className="text-emerald-600 font-bold shrink-0">在线秒回</span>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2 phone-scroll">
                  <div className="flex justify-start">
                    <div className="max-w-[82%] px-3 py-2 rounded-2xl rounded-tl-sm bg-white border border-zinc-200 text-xs text-zinc-800">
                      欢迎光临「{activeStoreName}」！选好商品可以随时问我规格、发货时间，诚心要的话也能聊个实惠价～
                    </div>
                  </div>
                  {(storeChatByShop[activeStoreName] || []).map((m, idx) => {
                    const matched = SHOP_CATALOG.find((p) => p.id === m.productId) || activeStoreProducts[0];
                    return (
                      <div key={idx} className={`flex ${m.sender === 'buyer' ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[82%] px-3 py-2 rounded-2xl text-xs space-y-2 ${
                            m.sender === 'buyer'
                              ? 'bg-zinc-900 text-white rounded-tr-sm'
                              : 'bg-white border border-zinc-200 text-zinc-800 rounded-tl-sm'
                          }`}
                        >
                          <div>{m.text}</div>
                          {typeof m.agreedPrice === 'number' && matched && (
                            <button
                              type="button"
                              onClick={() => {
                                const discountedProd: ShopProduct = {
                                  ...matched,
                                  price: m.agreedPrice!,
                                };
                                setActiveStoreName(null);
                                setPaySheetMode({ kind: 'self_single', product: discountedProd });
                              }}
                              className="w-full py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold"
                            >
                              按协商价 ¥{m.agreedPrice.toFixed(2)} 立即下单
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <form onSubmit={handleSendStoreChat} className="p-2.5 bg-white border-t border-zinc-200 flex items-center gap-2">
                  <input
                    type="text"
                    value={storeChatInput}
                    onChange={(e) => setStoreChatInput(e.target.value)}
                    placeholder="问问发货或试着讲价（例如：能便宜点吗 35）"
                    className="flex-1 h-9 px-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-900 focus:outline-none focus:border-zinc-400"
                  />
                  <button
                    type="submit"
                    disabled={!storeChatInput.trim()}
                    className="h-9 px-3.5 rounded-xl bg-[#EE4D2D] disabled:opacity-40 text-white text-xs font-bold shrink-0"
                  >
                    发送
                  </button>
                </form>
              </div>
            )}

            {storeTab === 'reviews' && (
              <div className="flex-1 overflow-y-auto p-3 space-y-2 phone-scroll bg-[#F7F8FA]">
                <div className="bg-white border border-zinc-200 rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-zinc-700">综合买家评分</span>
                  <span className="font-extrabold text-[#EE4D2D] tabular-nums">
                    ★ {activeStoreMetrics.rating} / 5.0
                  </span>
                </div>
                {activeStoreReviews.map((rv, i) => (
                  <div key={i} className="bg-white border border-zinc-200 rounded-2xl p-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-zinc-800">{rv.buyer}</span>
                      <span className="text-amber-500">
                        {'★'.repeat(rv.stars)}
                        <span className="text-zinc-300">{'★'.repeat(Math.max(0, 5 - rv.stars))}</span>
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600">{rv.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* NFC Reader Machine + Contactless Card Tap Animation */}
      {cardSwipeAnim && (
        <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-5">
          {cardSwipeAnim.phase === 'waiting' ? (
            <div className="w-full max-w-[300px] rounded-[28px] bg-white border border-zinc-200 p-5 shadow-2xl text-center space-y-4">
              <div className="relative h-52 flex flex-col items-center justify-end overflow-hidden rounded-2xl bg-zinc-950 border border-zinc-800 p-3">
                {/* Emerging NFC Reader Machine */}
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

                {/* Card Placed on NFC Reader Pad */}
                <div className="absolute top-3 z-10 w-44 h-24 rounded-xl p-3 text-left text-white shadow-2xl bg-gradient-to-br from-zinc-800 via-zinc-900 to-black border border-white/20 flex flex-col justify-between animate-bounce">
                  <div className="flex items-center justify-between">
                    <div className="w-6 h-4 rounded-sm bg-amber-300/90 border border-amber-100/60" />
                    <span className="text-[9.5px] font-mono tracking-widest text-emerald-300">
                      NFC 感应中
                    </span>
                  </div>
                  <div>
                    <div className="text-[9.5px] text-white/70 truncate">{cardSwipeAnim.cardLabel}</div>
                    <div className="text-base font-extrabold tabular-nums tracking-tight">
                      ¥{cardSwipeAnim.amount.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-sm font-extrabold text-zinc-900">
                  卡片已贴放 NFC 感应读卡机…
                </div>
                <div className="text-[11px] text-zinc-500">
                  正在感应扣款，请稍候 2 秒
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-[310px] rounded-[30px] bg-white border border-zinc-200 p-6 shadow-2xl text-center space-y-4 animate-bubble-pop">
              <div className="w-16 h-16 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/30">
                <Check className="w-8 h-8 stroke-[2.8]" />
              </div>
              <div className="space-y-1">
                <div className="text-base font-extrabold text-zinc-900">扣款成功</div>
                <div className="text-2xl font-extrabold text-zinc-950 tabular-nums">
                  ¥{cardSwipeAnim.amount.toFixed(2)}
                </div>
              </div>
              <div className="rounded-2xl bg-zinc-50 border border-zinc-200/80 p-3 text-[11.5px] text-zinc-600 space-y-1 text-left">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">扣款方式</span>
                  <span className="font-bold text-zinc-800 truncate">{cardSwipeAnim.cardLabel}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">消费项目</span>
                  <span className="font-bold text-zinc-800 truncate">{cardSwipeAnim.itemTitle}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">预计物流</span>
                  <span className="font-bold text-emerald-600">2~4 天送达</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCardSwipeAnim(null)}
                className="w-full h-11 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold"
              >
                完成
              </button>
            </div>
          )}
        </div>
      )}
      {/* Edit Order Shipping Address Modal */}
      {editingOrderTarget && (
        <div
          onClick={() => setEditingOrderTarget(null)}
          className="absolute inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[330px] rounded-[24px] bg-white border border-zinc-200 p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-extrabold text-zinc-900">修改订单收货地址</span>
              <button type="button" onClick={() => setEditingOrderTarget(null)}>
                <X className="w-4 h-4 text-zinc-400" />
              </button>
            </div>
            <div className="text-[11px] text-zinc-500 truncate">
              商品：{editingOrderTarget.productName} × {editingOrderTarget.quantity}
            </div>

            {addresses.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-zinc-500">快速选用已存收货地址</div>
                <div className="max-h-28 overflow-y-auto space-y-1 pr-0.5">
                  {addresses.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() =>
                        handleSaveOrderAddress({
                          ...a,
                          isManualOverride: true,
                        })
                      }
                      className="w-full text-left px-2.5 py-2 rounded-xl border border-zinc-200 hover:border-zinc-900 hover:bg-zinc-50 text-[11px] transition-colors"
                    >
                      <div className="font-bold text-zinc-900 truncate">
                        {a.recipient} · {a.phone}
                      </div>
                      <div className="text-zinc-500 truncate">
                        {a.districtName} {a.streetDetail}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 pt-1 border-t border-zinc-100">
              <div className="text-[11px] font-bold text-zinc-500">或直接编辑本单收货地址</div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={orderAddrRecipient}
                  onChange={(e) => setOrderAddrRecipient(e.target.value)}
                  placeholder="收件人"
                  className="w-full px-2.5 py-2 text-xs bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900"
                />
                <input
                  type="text"
                  value={orderAddrPhone}
                  onChange={(e) => setOrderAddrPhone(e.target.value)}
                  placeholder="联系电话"
                  className="w-full px-2.5 py-2 text-xs bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900"
                />
              </div>
              <input
                type="text"
                value={orderAddrDistrict}
                onChange={(e) => setOrderAddrDistrict(e.target.value)}
                placeholder="城市/区/街道片区"
                className="w-full px-2.5 py-2 text-xs bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900"
              />
              <input
                type="text"
                value={orderAddrStreet}
                onChange={(e) => setOrderAddrStreet(e.target.value)}
                placeholder="详细地址与门牌"
                className="w-full px-2.5 py-2 text-xs bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEditingOrderTarget(null)}
                className="h-9 rounded-xl bg-zinc-100 text-zinc-700 text-xs font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => handleSaveOrderAddress()}
                className="h-9 rounded-xl bg-zinc-900 text-white text-xs font-extrabold"
              >
                保存收货地址
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
