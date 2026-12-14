'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function StaffPage() {
  const [session, setSession] = useState<any>(null);
  const [breads, setBreads] = useState<any[]>([]);
  const [onsiteCart, setOnsiteCart] = useState<{ [id: number]: number }>({});
  const [loading, setLoading] = useState(false);

  const fetchData = async () => {
    const { data: sess } = await supabase
      .from('sessions')
      .select('*')
      .order('id', { ascending: false })
      .limit(1)
      .single();

    setSession(sess);

    if (sess) {
      const { data: bList } = await supabase
        .from('breads')
        .select('*')
        .eq('session_id', sess.id)
        .order('id', { ascending: true });
      setBreads(bList || []);
    }
  };

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 3000);
    return () => clearInterval(timer);
  }, []);

  const changeQty = (breadId: number, delta: number, maxQty: number) => {
    setOnsiteCart((prev) => {
      const next = (prev[breadId] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[breadId];
        return copy;
      }
      if (next > maxQty) return prev;
      return { ...prev, [breadId]: next };
    });
  };

  const handleOnsiteRegister = async () => {
    if (!session || !session.is_open) return alert('현재 영업 중이 아닙니다.');
    const items = Object.entries(onsiteCart)
      .filter(([, q]) => q > 0)
      .map(([breadId, quantity]) => ({
        bread_id: Number(breadId),
        quantity,
      }));

    if (items.length === 0) return alert('현장 손님이 예약할 빵을 선택해 주세요.');

    setLoading(true);
    const { data, error } = await supabase.rpc('create_reservation', {
      p_session_id: session.id,
      p_source: 'ONSITE',
      p_items: items,
    });
    setLoading(false);

    if (error) {
      alert('등록 실패: ' + error.message);
    } else {
      alert(`현장 손님 등록 완료! 대기번호는 [${data}번] 입니다.`);
      setOnsiteCart({});
      fetchData();
    }
  };

  return (
    <div className="min-h-screen bg-blue-50 p-4 max-w-lg mx-auto font-sans text-gray-800">
      <header className="bg-blue-700 text-white p-4 rounded-2xl shadow mb-5">
        <h1 className="text-xl font-bold">직원 전용 — 현장 손님 등록</h1>
        <p className="text-xs text-blue-100 mt-0.5">
          {session
            ? `${session.title} (${session.is_open ? '영업중' : '영업종료됨'})`
            : '오픈된 영업 회차가 없습니다'}
        </p>
      </header>

      {!session || !session.is_open ? (
        <div className="bg-white p-8 rounded-2xl shadow text-center text-gray-500">
          현재 영업 중이 아닙니다. 운영자가 회차를 오픈할 때까지 기다려 주세요.
        </div>
      ) : (
        <section className="bg-white p-5 rounded-2xl shadow">
          <h2 className="font-bold text-base mb-4">빵 종류 및 수량 선택 (남은 수량 실시간 차감)</h2>
          <div className="space-y-3 mb-5">
            {breads.map((b) => {
              const isSoldOut = b.remain_qty <= 0;
              const selected = onsiteCart[b.id] || 0;
              return (
                <div
                  key={b.id}
                  className={`flex justify-between items-center p-3 border rounded-xl ${
                    isSoldOut ? 'bg-gray-100 opacity-60' : 'bg-white'
                  }`}
                >
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      {b.name}
                      {isSoldOut && (
                        <span className="text-xs bg-red-600 text-white px-2 py-0.5 rounded">
                          품절
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500">
                      남은 수량: <strong className="text-blue-700">{b.remain_qty}개</strong> / {b.total_qty}개
                    </div>
                  </div>

                  {!isSoldOut && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => changeQty(b.id, -1, b.remain_qty)}
                        className="w-8 h-8 rounded-full bg-gray-200 font-bold"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-bold text-base">{selected}</span>
                      <button
                        onClick={() => changeQty(b.id, 1, b.remain_qty)}
                        className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold"
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            disabled={loading}
            onClick={handleOnsiteRegister}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl shadow"
          >
            {loading ? '등록 처리중...' : '현장 손님 대기번호 발급'}
          </button>
        </section>
      )}
    </div>
  );
}