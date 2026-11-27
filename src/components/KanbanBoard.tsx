'use client';
import { useState } from 'react';
import { KanbanColumn } from './KanbanColumn';
import type { KanbanColumnCampaign, PaginatedKanbanColumns } from '@/lib/services/kanbanDataService';

interface KanbanBoardProps {
  initialColumns: PaginatedKanbanColumns;
  session?: any;
}

const COLUMN_CONFIG: { title: string; campaignType: KanbanColumnCampaign; color: string }[] = [
  { title: 'Corrida Alphaville', campaignType: 'CORRIDA_ALPHAVILLE', color: 'border-cyan-400' },
  { title: 'Leads BPE25', campaignType: 'LEADS_BPE25', color: 'border-emerald-400' },
  { title: 'Leads - Whatsapp', campaignType: 'LEADS_WHATSAPP', color: 'border-teal-400' },
  { title: 'Pós-Venda (3d a 7d)', campaignType: 'POS_VENDA', color: 'border-sky-500' },
  { title: 'Expira HOJE', campaignType: 'CASHBACK_1D', color: 'border-rose-500' },
  { title: 'Expira em < 5d', campaignType: 'CASHBACK_5D', color: 'border-orange-500' },
  { title: 'Expira em < 10d', campaignType: 'CASHBACK_10D', color: 'border-yellow-400' },
  { title: 'Expira em < 15d', campaignType: 'CASHBACK_15D', color: 'border-green-400' },
  { title: 'Ausente > 45d', campaignType: 'AUSENTE_45D', color: 'border-purple-500' },
  { title: 'Ausente > 90d (Oferta)', campaignType: 'OFERTA_90D', color: 'border-indigo-500' }
];

export function KanbanBoard({ initialColumns, session }: KanbanBoardProps) {
  const [columnsState, setColumnsState] = useState<PaginatedKanbanColumns>(initialColumns);
  const [loadingMap, setLoadingMap] = useState<Partial<Record<KanbanColumnCampaign, boolean>>>({});

  const handleMessageSent = (clientId: string) => {
    setColumnsState(prev => {
      const next = { ...prev };
      for (const col of COLUMN_CONFIG) {
        const slice = next[col.campaignType];
        const filtered = slice.items.filter(c => c.id !== clientId);
        if (filtered.length !== slice.items.length) {
          next[col.campaignType] = {
            ...slice,
            items: filtered,
            total: Math.max(0, slice.total - 1)
          };
        }
      }
      return next;
    });
  };

  const handleLoadMore = async (campaignType: KanbanColumnCampaign) => {
    const current = columnsState[campaignType];
    if (!current || !current.hasMore || loadingMap[campaignType]) return;

    setLoadingMap(prev => ({ ...prev, [campaignType]: true }));
    try {
      const res = await fetch(
        `/api/vendedor/kanban?column=${encodeURIComponent(campaignType)}&offset=${current.items.length}&limit=100`
      );
      if (!res.ok) return;
      const data = await res.json();

      setColumnsState(prev => {
        const prevSlice = prev[campaignType];
        const seenIds = new Set(prevSlice.items.map(i => i.id));
        const merged = [...prevSlice.items, ...(data.items || []).filter((i: any) => !seenIds.has(i.id))];
        return {
          ...prev,
          [campaignType]: {
            items: merged,
            total: data.total ?? prevSlice.total,
            hasMore: Boolean(data.hasMore)
          }
        };
      });
    } catch (err) {
      console.error(`Erro ao carregar mais itens da coluna ${campaignType}:`, err);
    } finally {
      setLoadingMap(prev => ({ ...prev, [campaignType]: false }));
    }
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-6 pt-2 custom-scrollbar snap-x snap-mandatory">
      {COLUMN_CONFIG.map(col => {
        const slice = columnsState[col.campaignType];
        return (
          <KanbanColumn
            key={col.campaignType}
            title={col.title}
            clients={slice?.items || []}
            totalCount={slice?.total ?? 0}
            hasMore={Boolean(slice?.hasMore)}
            isLoadingMore={Boolean(loadingMap[col.campaignType])}
            onLoadMore={() => handleLoadMore(col.campaignType)}
            campaignType={col.campaignType}
            color={col.color}
            session={session}
            onMessageSent={handleMessageSent}
          />
        );
      })}
    </div>
  );
}
