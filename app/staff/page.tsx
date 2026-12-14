'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function StaffPage() {
  const [session, setSession] = useState<any>(null);
  const [breads, setBreads] = useState<any[]>([]);
  const [cart, setCart] = useState<{ [id: number]: number }>({});
  const [loading, setLoading] = useState(false);
  const [issuedResult, setIssuedResult] = useState<{
    queueNumber: number;
    pickupCode: string;
  } | null>(null);

  const maxTotalQty = session?.max_qty_per_person ?? 4;

  const fetchStaffData = async () => {
    const { data: sess } = await supabase
      .from('sessions')
      .select('id, title, is_open, max_qty_per_person')
      .order('id', { ascending: false })
      .limit(1)
      .single();

    setSession(sess);

    if (sess && sess.is_open) {
      const { data: breadList } = await supabase
        .from('breads')
        .select('id, name, price, onsite_remain_qty')
        .eq('session_id', sess.id)
        .order('id', { ascending: true });
      setBreads(breadList || []);
    } else {
      setBreads([]);
    }
  };

  useEffect(() => {
    fetchStaffData();
    const timer = setInterval(fetchStaffData, 5000);
    return () => clearInterval(timer);
  }, []);

  const totalSelectedQty = Object.values(cart).reduce((sum, q) => sum + q, 0);

  const changeQty = (breadId: number, delta: number, maxOnsiteQty: number) => {
    if (delta > 0 && totalSelectedQty + delta > maxTotalQty) {
      return alert(`1인 최대 ${maxTotalQty}개까지만 발급할 수 있습니다.`);
    }

    setCart((prev) => {
      const next = (prev[breadId] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[breadId];
        return copy;
      }
      if (next > maxOnsiteQty) return prev;
      return { ...prev, [breadId]: next };
    });
  };

  const handleOnsiteIssue = async () => {
    if (loading) return;
    if (!session || !session.is_open) return alert('현재 영업 중이 아닙니다.');

    const items = Object.entries(cart).map(([breadId, quantity]) => ({
      bread_id: Number(breadId),
      quantity,
    }));
    if (items.length === 0) return alert('손님이 요청한 빵을 선택해 주세요.');

    setLoading(true);
    const { data, error } = await supabase.rpc('create_reservation', {
      p_session_id: session.id,
      p_source: 'ONSITE',
      p_items: items,
    });
    setLoading(false);

    if (error) {
      alert('현장 접수 실패: ' + error.message);
      fetchStaffData();
    } else {
      setCart({});
      setIssuedResult({
        queueNumber: data.queue_number,
        pickupCode: data.pickup_code,
      });
      fetchStaffData();
    }
  };

  const totalPrice = breads.reduce(
    (sum, b) => sum + (cart[b.id] || 0) * b.price,
    0
  );

  return (
    <div className="min-h-screen bg-slate-100 p-4 max-w-lg mx-auto font-sans text-gray-800">
      <header className="bg-emerald-800 text-white p-4 rounded-2xl shadow mb-4 flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold">매장 현장 접수 (/staff)</h1>
          <p className="text-xs text-emerald-100 mt-0.5">
            {session ? `${session.title} · 현장 전용 재고 차감` : '회차 확인 중'}
          </p>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-bold ${session?.is_open ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'
            }`}
        >
          {session?.is_open ? '접수 가능' : '영업 종료'}
        </span>
      </header>

      {/* 방금 발급된 현장 번호표 안내 카드 */}
      {issuedResult && (
        <div className="bg-white border-4 border-emerald-600 rounded-2xl p-5 mb-4 text-center shadow-lg">
          <div className="text-xs font-extrabold text-emerald-700 mb-1">
            현장 대기번호 발급 완료 (손님께 안내해 주세요)
          </div>
          <div className="text-4xl font-extrabold text-gray-900 my-1">
            #{issuedResult.queueNumber}번
          </div>
          <div className="inline-block bg-gray-900 text-amber-300 font-mono text-2xl font-extrabold px-4 py-1.5 rounded-xl mt-1">
            수령 코드: {issuedResult.pickupCode}
          </div>
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setIssuedResult(null)}
              className="text-xs text-gray-500 underline"
            >
              안내창 닫기
            </button>
          </div>
        </div>
      )}

      {/* 현장 전용 재고 메뉴 선택 */}
      <section className="bg-white p-4 rounded-2xl shadow mb-4">
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-bold text-base">현장 전용 재고 목록</h2>
          <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded">
            1인 최대 {maxTotalQty}개 ({totalSelectedQty}/{maxTotalQty})
          </span>
        </div>

        {!session || !session.is_open ? (
          <div className="text-center py-8 text-gray-400">
            현재 영업 중이 아닙니다. 운영자 페이지에서 영업을 시작해 주세요.
          </div>
        ) : (
          <div className="space-y-2.5">
            {breads.map((bread) => {
              const onsiteAvail = bread.onsite_remain_qty ?? 0;
              const isSoldOut = onsiteAvail <= 0;
              const selected = cart[bread.id] || 0;
              return (
                <div
                  key={bread.id}
                  className={`flex justify-between items-center p-3 border rounded-xl ${isSoldOut ? 'bg-gray-100 opacity-60' : 'bg-white'
                    }`}
                >
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      {bread.name}
                      {isSoldOut && (
                        <span className="text-xs bg-red-600 text-white px-2 py-0.5 rounded">
                          현장 품절
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500">
                      {bread.price.toLocaleString()}원 ·{' '}
                      <span className="font-bold text-emerald-700">
                        현장 잔여: {onsiteAvail}개
                      </span>
                    </div>
                  </div>

                  {!isSoldOut && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => changeQty(bread.id, -1, onsiteAvail)}
                        className="w-8 h-8 rounded-lg bg-gray-200 font-bold"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-extrabold text-base">
                        {selected}
                      </span>
                      <button
                        type="button"
                        onClick={() => changeQty(bread.id, 1, onsiteAvail)}
                        className="w-8 h-8 rounded-lg bg-emerald-600 text-white font-bold"
                      >
                        +1
                      </button>
                      {onsiteAvail - selected >= 2 && totalSelectedQty + 2 <= maxTotalQty && (
                        <button
                          type="button"
                          onClick={() => changeQty(bread.id, 2, onsiteAvail)}
                          className="px-2 h-8 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold text-xs"
                        >
                          +2
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {session?.is_open && (
        <section className="bg-white p-4 rounded-2xl shadow">
          <div className="flex justify-between items-center mb-3">
            <button
              type="button"
              onClick={() => setCart({})}
              className="text-xs text-gray-500 underline"
            >
              선택 초기화
            </button>
            <div className="text-lg font-extrabold text-emerald-800">
              결제 예정: {totalPrice.toLocaleString()}원
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={handleOnsiteIssue}
            className="w-full bg-emerald-700 hover:bg-emerald-800 disabled:bg-gray-400 text-white font-bold py-3.5 rounded-xl text-base shadow"
          >
            {loading ? '현장 번호표 발급 중...' : '현장 대기번호 즉시 발급'}
          </button>
        </section>
      )}
    </div>
  );
}