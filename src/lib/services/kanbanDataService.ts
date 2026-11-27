import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getKanbanColumns, ClientInteractions, KanbanColumns } from '@/lib/utils/kanbanLogic';
import { startOfTodayUTC } from '@/lib/utils/dateUtils';

export const MAX_COLUMN_PAGE_SIZE = 100;

export type KanbanColumnCampaign =
  | 'CORRIDA_ALPHAVILLE'
  | 'LEADS_BPE25'
  | 'LEADS_WHATSAPP'
  | 'POS_VENDA'
  | 'CASHBACK_1D'
  | 'CASHBACK_5D'
  | 'CASHBACK_10D'
  | 'CASHBACK_15D'
  | 'AUSENTE_45D'
  | 'OFERTA_90D';

const COLUMN_KEY_BY_CAMPAIGN: Record<KanbanColumnCampaign, keyof KanbanColumns> = {
  CORRIDA_ALPHAVILLE: 'colCorridaAlphaville',
  LEADS_BPE25: 'colBpe25',
  LEADS_WHATSAPP: 'colLeadsWhatsapp',
  POS_VENDA: 'colPosVenda',
  CASHBACK_1D: 'col1d',
  CASHBACK_5D: 'col5d',
  CASHBACK_10D: 'col10d',
  CASHBACK_15D: 'col15d',
  AUSENTE_45D: 'col45d',
  OFERTA_90D: 'col90d'
};

export interface PaginatedColumnSlice {
  items: any[];
  total: number;
  hasMore: boolean;
}

export type PaginatedKanbanColumns = Record<KanbanColumnCampaign, PaginatedColumnSlice>;

export interface SellerKpiStats {
  sellerName: string;
  msgs1d: number;
  diffMsgs1d: number;
  msgs7d: number;
  diffMsgs7d: number;
  msgs30d: number;
  conv30d: number;
  diffMsgs30d: number;
  diffConv30d: number;
}

function createNoStoreSupabase(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      global: {
        fetch: (url, options) => fetch(url, { ...options, cache: 'no-store' })
      }
    }
  );
}

/**
 * Fetches all rows from a table/view in parallel batches of 1000 to bypass PostgREST's 1000-row cap
 * without sequential round-trip latency.
 */
async function fetchAllParallel<T = any>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; count?: number | null; error: any }>
): Promise<T[]> {
  const step = 1000;
  const first = await buildQuery(0, step - 1);
  if (first.error) {
    console.error('Erro em fetchAllParallel:', first.error);
    return [];
  }

  const rows: T[] = first.data ? [...first.data] : [];
  const total = first.count ?? rows.length;
  if (rows.length < step || total <= step) {
    return rows;
  }

  const promises: PromiseLike<{ data: T[] | null; error: any }>[] = [];
  for (let offset = step; offset < total; offset += step) {
    promises.push(buildQuery(offset, offset + step - 1));
  }

  const rest = await Promise.all(promises);
  for (const res of rest) {
    if (res.data && res.data.length > 0) {
      rows.push(...res.data);
    }
  }
  return rows;
}

function getPhoneKeys(phone: string | null | undefined): string[] {
  if (!phone) return [];
  const d = phone.replace(/\D/g, '');
  if (!d) return [];
  if (d.length >= 10) {
    return [d, `${d.slice(0, 2)}${d.slice(-8)}`];
  }
  return [d];
}

function deduplicateClients(
  radarRows: any[],
  prefMap: Map<string, string>,
  createdAtMap: Map<string, string>
): any[] {
  const clients: any[] = [];
  const idIndex = new Map<string, number>();
  const phoneIndex = new Map<string, number>();

  for (const row of radarRows) {
    row.preferences = prefMap.get(row.id) || null;
    row.created_at = createdAtMap.get(row.id) || row.created_at || null;

    let existingIdx = idIndex.get(row.id);
    const pKeys = getPhoneKeys(row.phone);
    if (existingIdx === undefined) {
      for (const key of pKeys) {
        const found = phoneIndex.get(key);
        if (found !== undefined) {
          existingIdx = found;
          break;
        }
      }
    }

    if (existingIdx === undefined) {
      const idx = clients.length;
      clients.push(row);
      idIndex.set(row.id, idx);
      for (const key of pKeys) {
        phoneIndex.set(key, idx);
      }
    } else {
      const existing = clients[existingIdx];
      const hasPurchaseExisting = (existing.total_spent && existing.total_spent > 0) || Boolean(existing.last_purchase_date);
      const hasPurchaseNew = (row.total_spent && row.total_spent > 0) || Boolean(row.last_purchase_date);

      let replace = false;
      if (!hasPurchaseExisting && hasPurchaseNew) {
        replace = true;
      } else if (!hasPurchaseExisting && !hasPurchaseNew) {
        const existingScore = (existing.cashback_balance || 0) * 1000 + (existing.lead_score || 0);
        const newScore = (row.cashback_balance || 0) * 1000 + (row.lead_score || 0);
        if (newScore > existingScore) {
          replace = true;
        }
      }

      if (replace) {
        clients[existingIdx] = row;
        idIndex.set(row.id, existingIdx);
        for (const key of pKeys) {
          phoneIndex.set(key, existingIdx);
        }
      }
    }
  }

  return clients;
}

async function computeComputedColumns(includeStats: boolean, sessionId?: string) {
  const supabase = createNoStoreSupabase();

  const thirtyDaysAgoCooldown = new Date();
  thirtyDaysAgoCooldown.setDate(thirtyDaysAgoCooldown.getDate() - 30);
  thirtyDaysAgoCooldown.setHours(0, 0, 0, 0);
  const thirtyDaysCooldownISO = thirtyDaysAgoCooldown.toISOString();

  const [prefRows, radarRows, allInteractions] = await Promise.all([
    fetchAllParallel<{ id: string; preferences: string | null; created_at: string | null }>((from, to) =>
      supabase
        .from('clients')
        .select('id, preferences, created_at', { count: 'exact' })
        .not('preferences', 'is', null)
        .order('id')
        .range(from, to)
    ),
    fetchAllParallel<any>((from, to) =>
      supabase
        .from('vw_client_radar')
        .select('*', { count: 'exact' })
        .order('id')
        .range(from, to)
    ),
    fetchAllParallel<any>((from, to) =>
      supabase
        .from('client_interactions')
        .select(includeStats ? 'client_id, campaign_type, created_at, user_id, sales_attribution(id)' : 'client_id, campaign_type, created_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to)
    )
  ]);

  const prefMap = new Map<string, string>();
  const createdAtMap = new Map<string, string>();
  for (const p of prefRows) {
    if (p.preferences) prefMap.set(p.id, p.preferences);
    if (p.created_at) createdAtMap.set(p.id, p.created_at);
  }

  const clients = deduplicateClients(radarRows, prefMap, createdAtMap);

  const lastInteractions: Record<string, ClientInteractions> = {};
  const totalMessagesByClient: Record<string, number> = {};

  const thirtyDaysAgoStatsISO = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const sevenDaysAgoISO = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const todayStr = startOfTodayUTC();

  type UserStats = { m1: number; m7: number; m30: number; s30: number };
  const statsByUser: Record<string, UserStats> = {};

  for (const int of allInteractions) {
    // Contagem histórica geral de mensagens recebidas por cliente (excluindo NAO_SE_APLICA)
    if (int.client_id && int.campaign_type !== 'NAO_SE_APLICA') {
      totalMessagesByClient[int.client_id] = (totalMessagesByClient[int.client_id] || 0) + 1;
    }

    // Últimas interações dos últimos 30 dias para lógica de Cooldown e Pós-Venda
    if (int.created_at >= thirtyDaysCooldownISO) {
      if (!lastInteractions[int.client_id]) {
        lastInteractions[int.client_id] = { latest: null, latestPosVenda: null };
      }
      const record = lastInteractions[int.client_id];
      if (!record.latest) {
        record.latest = { date: int.created_at, campaign: int.campaign_type };
      }
      if (!record.latestPosVenda && int.campaign_type === 'POS_VENDA') {
        record.latestPosVenda = { date: int.created_at, campaign: int.campaign_type };
      }
    }

    // Estatísticas do vendedor (últimos 30 dias)
    if (includeStats && sessionId && int.user_id && int.created_at >= thirtyDaysAgoStatsISO) {
      if (!statsByUser[int.user_id]) {
        statsByUser[int.user_id] = { m1: 0, m7: 0, m30: 0, s30: 0 };
      }
      const hasSale = int.sales_attribution && int.sales_attribution.length > 0;
      statsByUser[int.user_id].m30++;
      if (hasSale) statsByUser[int.user_id].s30++;
      if (int.created_at >= sevenDaysAgoISO) statsByUser[int.user_id].m7++;
      if (int.created_at >= todayStr) statsByUser[int.user_id].m1++;
    }
  }

  const columns = getKanbanColumns(clients, lastInteractions, new Set(), new Date(), totalMessagesByClient);

  const stats: SellerKpiStats = {
    sellerName: 'Vendedor',
    msgs1d: 0,
    diffMsgs1d: 0,
    msgs7d: 0,
    diffMsgs7d: 0,
    msgs30d: 0,
    conv30d: 0,
    diffMsgs30d: 0,
    diffConv30d: 0
  };

  if (includeStats && sessionId) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('name')
      .eq('id', sessionId)
      .single();

    if (profile) stats.sellerName = profile.name;

    const myStats = statsByUser[sessionId] || { m1: 0, m7: 0, m30: 0, s30: 0 };
    stats.msgs1d = myStats.m1;
    stats.msgs7d = myStats.m7;
    stats.msgs30d = myStats.m30;
    stats.conv30d = stats.msgs30d > 0 ? (myStats.s30 / stats.msgs30d) * 100 : 0;

    const otherActiveUsers = Object.keys(statsByUser).filter(id => id !== sessionId && statsByUser[id].m30 > 50);
    const otherUsers =
      otherActiveUsers.length > 0
        ? otherActiveUsers
        : Object.keys(statsByUser).filter(id => id !== sessionId);

    if (otherUsers.length > 0) {
      let teamM1 = 0;
      let teamM7 = 0;
      let teamM30 = 0;
      let teamC30 = 0;

      for (const id of otherUsers) {
        const u = statsByUser[id];
        teamM1 += u.m1;
        teamM7 += u.m7;
        teamM30 += u.m30;
        teamC30 += u.m30 > 0 ? (u.s30 / u.m30) * 100 : 0;
      }

      teamM1 /= otherUsers.length;
      teamM7 /= otherUsers.length;
      teamM30 /= otherUsers.length;
      teamC30 /= otherUsers.length;

      stats.diffMsgs1d = teamM1 > 0 ? ((stats.msgs1d - teamM1) / teamM1) * 100 : stats.msgs1d > 0 ? 100 : 0;
      stats.diffMsgs7d = teamM7 > 0 ? ((stats.msgs7d - teamM7) / teamM7) * 100 : stats.msgs7d > 0 ? 100 : 0;
      stats.diffMsgs30d = teamM30 > 0 ? ((stats.msgs30d - teamM30) / teamM30) * 100 : stats.msgs30d > 0 ? 100 : 0;
      stats.diffConv30d = teamC30 > 0 ? ((stats.conv30d - teamC30) / teamC30) * 100 : stats.conv30d > 0 ? 100 : 0;
    } else {
      if (stats.msgs1d > 0) stats.diffMsgs1d = 100;
      if (stats.msgs7d > 0) stats.diffMsgs7d = 100;
      if (stats.msgs30d > 0) stats.diffMsgs30d = 100;
      if (stats.conv30d > 0) stats.diffConv30d = 100;
    }
  }

  return { columns, stats };
}

export async function getKanbanInitialData(sessionId?: string, pageSize: number = MAX_COLUMN_PAGE_SIZE) {
  const safeLimit = Math.min(Math.max(1, pageSize), MAX_COLUMN_PAGE_SIZE);
  const { columns, stats } = await computeComputedColumns(true, sessionId);

  const paginatedColumns = {} as PaginatedKanbanColumns;
  (Object.keys(COLUMN_KEY_BY_CAMPAIGN) as KanbanColumnCampaign[]).forEach(campaign => {
    const list = columns[COLUMN_KEY_BY_CAMPAIGN[campaign]] || [];
    const items = list.slice(0, safeLimit);
    paginatedColumns[campaign] = {
      items,
      total: list.length,
      hasMore: items.length < list.length
    };
  });

  return { paginatedColumns, stats };
}

export async function getKanbanColumnPage(
  campaign: KanbanColumnCampaign,
  offset: number = 0,
  limit: number = MAX_COLUMN_PAGE_SIZE
): Promise<PaginatedColumnSlice> {
  const safeOffset = Math.max(0, offset);
  const safeLimit = Math.min(Math.max(1, limit), MAX_COLUMN_PAGE_SIZE);

  const { columns } = await computeComputedColumns(false);
  const colKey = COLUMN_KEY_BY_CAMPAIGN[campaign];
  const list = columns[colKey] || [];
  const items = list.slice(safeOffset, safeOffset + safeLimit);

  return {
    items,
    total: list.length,
    hasMore: safeOffset + items.length < list.length
  };
}
