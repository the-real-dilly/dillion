export type BuyAmount = 1 | 10 | 100 | 'MAX';

export type DistrictId =
  | 'main_street'
  | 'downtown'
  | 'industrial'
  | 'financial'
  | 'tech_park'
  | 'global_hq'
  | 'luxury'
  | 'spaceport';

export type BusinessScope = 'city' | 'regional' | 'space';

export type IndustryId =
  | 'retail'
  | 'food'
  | 'services'
  | 'logistics'
  | 'energy'
  | 'entertainment'
  | 'finance'
  | 'technology'
  | 'manufacturing'
  | 'aerospace'
  | 'mining'
  | 'galactic';

export type ManagerTier = 'basic' | 'regional' | 'executive' | 'global' | 'legendary';

export type RegionId =
  | 'north_america'
  | 'europe'
  | 'asia'
  | 'south_america'
  | 'middle_east'
  | 'africa'
  | 'oceania';

export type ResearchCategory =
  | 'automation'
  | 'manufacturing'
  | 'ai'
  | 'logistics'
  | 'financial'
  | 'robotics'
  | 'space'
  | 'materials'
  | 'quantum';

export type PlanetId =
  | 'earth_orbit'
  | 'moon'
  | 'asteroid_belt'
  | 'mars'
  | 'europa'
  | 'titan'
  | 'galactic_exchange';

export type TabId =
  | 'dashboard'
  | 'businesses'
  | 'city'
  | 'corporate'
  | 'acquisitions'
  | 'global'
  | 'space'
  | 'research'
  | 'achievements'
  | 'prestige'
  | 'exchange'
  | 'multiplayer';

export interface BusinessMilestone {
  count: number;
  revenueMult?: number;
  speedMult?: number;
  label: string;
}

export interface BusinessDef {
  id: string;
  name: string;
  tagline: string;
  scope: BusinessScope;
  district: DistrictId;
  industry: IndustryId;
  regionId?: RegionId;
  planetId?: PlanetId;
  baseCost: string;
  costGrowth: number;
  baseRevenue: string;
  baseDuration: number; // seconds
  icon: string;
  accentColor: string;
  buildingStyle:
    | 'stand'
    | 'kiosk'
    | 'wash'
    | 'diner'
    | 'bakery'
    | 'market'
    | 'station'
    | 'theater'
    | 'bank'
    | 'tech'
    | 'factory'
    | 'tower'
    | 'resort'
    | 'launchpad'
    | 'orbital';
  milestones: BusinessMilestone[];
}

export interface BusinessRuntime {
  id: string;
  owned: number;
  progress: number; // seconds elapsed in current cycle
  running: boolean; // manual cycle active when no manager
  totalEarned: string; // Decimal string
  cyclesCompleted: number;
  lastBuiltAt: number; // timestamp for construction animation in 3D city
}

export interface ManagerDef {
  id: string;
  name: string;
  title: string;
  tier: ManagerTier;
  businessId?: string; // primary business automated; executives+ can also be assigned to any business
  assignable: boolean;
  hireCost: string;
  upgradeBaseCost: string;
  upgradeGrowth: number;
  revenueBonusPerLevel: number; // e.g., 0.15 = +15% per level
  speedBonusPerLevel: number; // e.g., 0.08 = +8% speed per level
  costDiscount: number; // e.g., 0.05 = 5% cheaper purchases
  globalBonus?: number; // bonus across all businesses for executive/global/legendary
  bio: string;
}

export interface ManagerRuntime {
  id: string;
  hired: boolean;
  level: number;
  assignedBusinessId: string | null;
}

export type UpgradeEffect =
  | { kind: 'business_rev'; businessId: string; mult: number }
  | { kind: 'business_speed'; businessId: string; mult: number }
  | { kind: 'global_rev'; mult: number }
  | { kind: 'global_speed'; mult: number }
  | { kind: 'cost_discount'; pct: number }
  | { kind: 'offline_cap'; extraHours: number }
  | { kind: 'offline_eff'; pct: number }
  | { kind: 'manager_boost'; mult: number }
  | { kind: 'starting_cash'; amount: string }
  | { kind: 'unlock_district'; districtId: DistrictId }
  | { kind: 'unlock_space' }
  | { kind: 'research_slots'; extra: number }
  | { kind: 'ep_rate_bonus'; extraPerEp: number }
  | { kind: 'ep_gain_mult'; mult: number }
  | { kind: 'research_speed'; mult: number }
  | { kind: 'city_rev'; mult: number }
  | { kind: 'space_rev'; mult: number }
  | { kind: 'auto_starter_board' }
  | { kind: 'keep_corp_formed' }
  | { kind: 'unlock_regions_starter' }
  | { kind: 'click_surge'; mult: number };

export interface UpgradeDef {
  id: string;
  name: string;
  description: string;
  cost: string;
  currency: 'cash' | 'ep';
  category: 'business' | 'global' | 'speed' | 'prestige';
  tier?: 'foundation' | 'expansion' | 'sovereign' | 'intergalactic';
  requiresBusiness?: { id: string; count: number };
  requiresPrestigeCount?: number;
  effect: UpgradeEffect;
}

export interface EpInvestmentDef {
  id: string;
  name: string;
  tagline: string;
  baseCost: number;
  costGrowth: number;
  maxLevel?: number;
  bonusPerLevelLabel: string;
  kind: 'global_rev' | 'global_speed' | 'cost_discount' | 'research_speed' | 'ep_gain' | 'passive_income';
}

export interface EpPowerupDef {
  id: string;
  name: string;
  description: string;
  costEp: number;
  icon: string;
  kind: 'time_warp' | 'surge_boost';
  hours?: number;
  minCash?: string;
  mult?: number;
  speedMult?: number;
  durationSec?: number;
}

export interface ExecutiveSuitDef {
  id: string;
  name: string;
  badge: string;
  tier: 'executive' | 'mogul' | 'sovereign' | 'galactic';
  costEp: number;
  accent: string;
  description: string;
  revMult: number;
  speedMult: number;
  epGainPct: number;
  regionalMult: number;
  spaceMult: number;
  passiveMult: number;
  offlineHours: number;
}

export interface ActiveBoost {
  id: string;
  label: string;
  mult: number;
  speedMult: number;
  remainingSec: number;
  source: 'ep' | 'syndicate' | 'project';
}

export interface StockHolding {
  shares: number;
  avgCost: number;
}

export interface CompetitorDef {
  id: string;
  name: string;
  ticker: string;
  industry: IndustryId;
  regionId: RegionId;
  baseValuation: string;
  baseRevenuePerSec: string;
  baseExpensesPerSec: string;
  baseAssets: string;
  marketShare: number; // % of sector
  growthRate: number; // % per minute
  synergyBonus: number; // global % boost once acquired
  description: string;
}

export interface CompetitorRuntime {
  id: string;
  currentValuation: string;
  currentRevenuePerSec: string;
  currentExpensesPerSec: string;
  sharesOwnedPct: number; // 0 to 100
  acquired: boolean;
  acquiredAt: number | null;
  negotiatedDiscount: number; // 0 to 0.30
  lastNegotiatedAt: number;
}

export interface DivisionDef {
  id: string;
  name: string;
  industry: IndustryId;
  cost: string;
  multiplier: number;
  description: string;
}

export interface RealEstateDef {
  id: string;
  name: string;
  district: DistrictId;
  cost: string;
  incomePerSec: string;
  valuationBoost: string;
  globalMult: number;
}

export interface MergerDef {
  id: string;
  name: string;
  businessA: string;
  businessB: string;
  minOwnedEach: number;
  cost: string;
  synergyMult: number;
  description: string;
}

export interface AcquisitionHistoryEntry {
  id: string;
  competitorId: string;
  competitorName: string;
  pricePaid: string;
  revenueAdded: string;
  timestamp: number;
}

export interface CorporateState {
  formed: boolean;
  companyName: string;
  hqLevel: number;
  divisions: string[];
  mergers: string[];
  realEstate: Record<string, number>;
  subsidiaries: string[]; // competitor IDs spun into operating subsidiaries
  competitors: Record<string, CompetitorRuntime>;
  acquisitionHistory: AcquisitionHistoryEntry[];
}

export type MarketCondition = 'boom' | 'steady' | 'rally' | 'volatile';

export interface RegionDef {
  id: RegionId;
  name: string;
  hqCity: string;
  unlockCost: string;
  hqCost: string;
  localBonusLabel: string;
  revenueMult: number;
  speedMult: number;
  mapX: number; // SVG percentage 0-100
  mapY: number;
  accent: string;
  description: string;
}

export interface RegionRuntime {
  id: RegionId;
  unlocked: boolean;
  hqBuilt: boolean;
  condition: MarketCondition;
  conditionTimer: number;
}

export interface ResearchDef {
  id: string;
  name: string;
  category: ResearchCategory;
  tier: 1 | 2 | 3;
  cost: string;
  durationSec: number;
  prerequisites: string[];
  description: string;
  effect: UpgradeEffect;
}

export interface ActiveResearch {
  id: string;
  startedAt: number;
  elapsed: number;
  duration: number;
}

export interface PlanetDef {
  id: PlanetId;
  name: string;
  subtitle: string;
  unlockCost: string;
  orbitRadius: number;
  orbitSpeed: number;
  color: string;
  size: number;
  resourceName: string;
  baseResourceRate: number;
  colonyCost: string;
  factoryCost: string;
  description: string;
}

export interface PlanetRuntime {
  id: PlanetId;
  unlocked: boolean;
  colonies: number;
  orbitalFactories: number;
  storedResource: number;
}

export interface SupplyRoute {
  id: string;
  from: PlanetId;
  to: PlanetId;
  ships: number;
  shipCost: string;
  revenueMultiplier: number; // multiplier boost to space economy per ship
  label: string;
}

export interface SpaceState {
  unlocked: boolean;
  planets: Record<PlanetId, PlanetRuntime>;
  routes: Record<string, number>; // routeId -> ships count
  shipmentsDelivered: number;
}

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  category: 'wealth' | 'empire' | 'corporate' | 'global' | 'space' | 'prestige';
  rewardBonusPct: number; // permanent additive global bonus %
  icon: string;
}

export interface DailyChallenge {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  claimed: boolean;
  kind: 'buy_units' | 'collect_cycles' | 'earn_cash' | 'hire_manager' | 'complete_research';
  rewardCashMultSec: number; // reward = N seconds of current revenue/s (min $500)
}

export interface CityLandmarkDef {
  id: string;
  name: string;
  district: DistrictId;
  cost: string;
  globalBonusPct: number;
  description: string;
}

export interface SettingsState {
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  muted: boolean;
  musicEnabled: boolean;
  cityDayNightMode: 'auto' | 'day' | 'sunset' | 'night';
  graphicsQuality: 'high' | 'medium';
  scientificNotation: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  tone: 'emerald' | 'gold' | 'sky' | 'amber';
  createdAt: number;
}

export interface OfflineReport {
  elapsedSeconds: number;
  earned: string;
  efficiencyPct: number;
}

export interface SaveFile {
  version: number;
  savedAt: number;
  createdAt: number;
  cash: string;
  lifetimeEarnings: string;
  runEarnings: string;
  empirePoints: string;
  totalEmpirePointsEarned: string;
  prestigeCount: number;
  buyAmount: BuyAmount;
  businesses: Record<string, BusinessRuntime>;
  managers: Record<string, ManagerRuntime>;
  upgrades: string[];
  prestigeUpgrades: string[];
  epInvestments: Record<string, number>;
  gildedBusinesses: string[];
  ownedSuits: string[];
  equippedSuitId: string | null;
  activeBoosts: ActiveBoost[];
  stockPortfolio: Record<string, StockHolding>;
  multiplayerName: string;
  multiplayerServerUrl: string;
  unlockedDistricts: DistrictId[];
  landmarks: string[];
  corporate: CorporateState;
  regions: Record<RegionId, RegionRuntime>;
  researchCompleted: string[];
  activeResearch: ActiveResearch[];
  space: SpaceState;
  achievements: string[];
  dailyDate: string;
  dailyChallenges: DailyChallenge[];
  revenueHistory: number[]; // last 40 log10-safe revenue/s samples for sparkline
  totalUnitsBought: number;
  totalClicks: number;
  totalCycles: number;
  settings: SettingsState;
}
