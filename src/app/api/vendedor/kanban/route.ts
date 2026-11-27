import { NextRequest, NextResponse } from 'next/server';
import {
  getKanbanColumnPage,
  KanbanColumnCampaign,
  MAX_COLUMN_PAGE_SIZE
} from '@/lib/services/kanbanDataService';

const VALID_COLUMNS = new Set<KanbanColumnCampaign>([
  'CORRIDA_ALPHAVILLE',
  'LEADS_BPE25',
  'LEADS_WHATSAPP',
  'POS_VENDA',
  'CASHBACK_1D',
  'CASHBACK_5D',
  'CASHBACK_10D',
  'CASHBACK_15D',
  'AUSENTE_45D',
  'OFERTA_90D'
]);

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const column = searchParams.get('column') as KanbanColumnCampaign | null;
    const offsetParam = Number(searchParams.get('offset') ?? '0');
    const limitParam = Number(searchParams.get('limit') ?? String(MAX_COLUMN_PAGE_SIZE));

    if (!column || !VALID_COLUMNS.has(column)) {
      return NextResponse.json({ error: 'Coluna inválida' }, { status: 400 });
    }

    const offset = Number.isFinite(offsetParam) ? Math.max(0, Math.floor(offsetParam)) : 0;
    const limit = Number.isFinite(limitParam)
      ? Math.min(Math.max(1, Math.floor(limitParam)), MAX_COLUMN_PAGE_SIZE)
      : MAX_COLUMN_PAGE_SIZE;

    const result = await getKanbanColumnPage(column, offset, limit);

    return NextResponse.json({
      column,
      offset,
      limit,
      ...result
    });
  } catch (error) {
    console.error('Erro ao paginar coluna do Kanban:', error);
    return NextResponse.json({ error: 'Erro interno ao buscar coluna' }, { status: 500 });
  }
}
