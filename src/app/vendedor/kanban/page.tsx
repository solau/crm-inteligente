import { KanbanBoard } from '@/components/KanbanBoard';
import SyncKanbanButton from '@/components/SyncKanbanButton';
import HourlyGoalMonitor from '@/components/HourlyGoalMonitor';
import { getSession } from '@/lib/auth';
import { getKanbanInitialData, MAX_COLUMN_PAGE_SIZE } from '@/lib/services/kanbanDataService';

export default async function KanbanPage() {
  const session = await getSession();
  const { paginatedColumns, stats } = await getKanbanInitialData(session?.id, MAX_COLUMN_PAGE_SIZE);

  const {
    sellerName,
    msgs1d,
    diffMsgs1d,
    msgs7d,
    diffMsgs7d,
    msgs30d,
    conv30d,
    diffMsgs30d,
    diffConv30d
  } = stats;

  return (
    <div className="min-h-screen bg-black/90 pt-8 px-4 md:px-8 relative">
      <div className="max-w-[1600px] mx-auto pt-4">
        <div className="mb-6 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full xl:w-auto">
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-white/90">Kanban Inteligente</h1>
              <p className="text-white/50 text-xs md:text-sm">Organização automática com base no ciclo de vida e cashback do cliente.</p>
            </div>
            <SyncKanbanButton />
          </div>
          
          {/* Header KPI do Vendedor */}
          {session?.id && (
            <div className="flex flex-wrap items-center gap-4 bg-white/5 border border-white/10 rounded-2xl px-4 py-2">
              <div className="flex items-center gap-3 border-r border-white/10 pr-4">
                <div className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                  {sellerName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-white/50">Atendente</p>
                  <p className="text-sm font-bold text-white/90 capitalize whitespace-nowrap">{sellerName}</p>
                </div>
              </div>
              
              <div className="flex items-center gap-6 pl-1">
                {/* HOJE */}
                <div className="flex flex-col">
                  <p className="text-[10px] uppercase tracking-wider text-white/50">Hoje (Meta)</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`text-lg font-black leading-none ${msgs1d >= 60 ? 'text-emerald-500' : 'text-white/90'}`}>
                      {msgs1d}
                    </span>
                    <span className="text-xs font-medium text-white/30 leading-none">/ 60</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className={`text-[10px] font-bold ${diffMsgs1d > 0 ? 'text-emerald-500' : diffMsgs1d < 0 ? 'text-red-400' : 'text-white/50'}`}>
                      {diffMsgs1d > 0 ? '+' : ''}{diffMsgs1d.toFixed(0)}%
                    </span>
                    <span className="text-[10px] text-white/30">vs eq.</span>
                  </div>
                </div>
                
                {/* 7 DIAS */}
                <div className="border-l border-white/10 pl-6 flex flex-col">
                  <p className="text-[10px] uppercase tracking-wider text-white/50">7 Dias</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`text-lg font-black leading-none ${msgs7d >= 420 ? 'text-emerald-500' : 'text-white/90'}`}>
                      {msgs7d}
                    </span>
                    <span className="text-xs font-medium text-white/30 leading-none">/ 420</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className={`text-[10px] font-bold ${diffMsgs7d > 0 ? 'text-emerald-500' : diffMsgs7d < 0 ? 'text-red-400' : 'text-white/50'}`}>
                      {diffMsgs7d > 0 ? '+' : ''}{diffMsgs7d.toFixed(0)}%
                    </span>
                    <span className="text-[10px] text-white/30">vs eq.</span>
                  </div>
                </div>

                {/* 30 DIAS */}
                <div className="border-l border-white/10 pl-6 flex flex-col">
                  <p className="text-[10px] uppercase tracking-wider text-white/50">30 Dias</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`text-lg font-black leading-none ${msgs30d >= 1800 ? 'text-emerald-500' : 'text-white/90'}`}>
                      {msgs30d}
                    </span>
                    <span className="text-xs font-medium text-white/30 leading-none">/ 1800</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className={`text-[10px] font-bold ${diffMsgs30d > 0 ? 'text-emerald-500' : diffMsgs30d < 0 ? 'text-red-400' : 'text-white/50'}`}>
                      {diffMsgs30d > 0 ? '+' : ''}{diffMsgs30d.toFixed(0)}%
                    </span>
                    <span className="text-[10px] text-white/30">vs eq.</span>
                  </div>
                </div>

                {/* CONVERSÃO MÊS */}
                <div className="border-l border-white/10 pl-6 flex flex-col">
                  <p className="text-[10px] uppercase tracking-wider text-white/50">Conversão (Meta)</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`text-lg font-black leading-none ${conv30d >= 6 ? 'text-emerald-500' : 'text-indigo-400'}`}>
                      {conv30d.toFixed(1)}%
                    </span>
                    <span className="text-xs font-medium text-white/30 leading-none">/ 6%</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className={`text-[10px] font-bold ${diffConv30d > 0 ? 'text-emerald-500' : diffConv30d < 0 ? 'text-red-400' : 'text-white/50'}`}>
                      {diffConv30d > 0 ? '+' : ''}{diffConv30d.toFixed(0)}%
                    </span>
                    <span className="text-[10px] text-white/30">vs eq.</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Monitor Horário de Mensagens com Alerta Sonoro de Sirene */}
        <HourlyGoalMonitor 
          initialMsgsToday={msgs1d} 
          sellerName={sellerName} 
          className="mb-6" 
        />
        
        {/* Kanban Board Container */}
        <KanbanBoard 
          initialColumns={paginatedColumns} 
          session={session}
        />
      </div>
    </div>
  );
}
