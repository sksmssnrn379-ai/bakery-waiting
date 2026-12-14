'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// 피크타임 1인 1회 최대 예약 가능 수량 (필요시 숫자 변경)
const MAX_TOTAL_QTY = 4;

export default function CustomerPage() {
  const [session, setSession] = useState<any>(null);
  const [breads, setBreads] = useState<any[]>([]);
  const [cart, setCart] = useState<{ [id: number]: number }>({});
  const [myQueueNum, setMyQueueNum] = useState<number | null>(null);
  const [lookupNum, setLookupNum] = useState('');
  const [myQueueInfo, setMyQueueInfo] = useState<any>(null);
  const [aheadCount, setAheadCount] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  const fetchData = async () => {
    const { data: sess } = await supabase
      .from('sessions')
      .select('id, title, is_open')
      .order('id', { ascending: false })
      .limit(1)
      .single();

    setSession(sess);

    if (sess) {
      // 영업 중일 때만 빵 목록 조회 (영업 종료 시 불필요한 쿼리 생략)
      if (sess.is_open) {
        const { data: breadList } = await supabase
          .from('breads')
          .select('id, name, price, remain_qty')
          .eq('session_id', sess.id)
          .order('id', { ascending: true });
        setBreads(breadList || []);
      }

      // 대기번호를 조회하려는 손님만 대기열 테이블 쿼리 실행 (DB 부하 감소)
      const targetNum = myQueueNum || (lookupNum ? Number(lookupNum) : null);
      if (targetNum) {
        const { data: qData } = await supabase
          .from('queues')
          .select('queue_number, status, reservations(quantity, breads(name))')
          .eq('session_id', sess.id)
          .eq('queue_number', targetNum)
          .single();

        setMyQueueInfo(qData || null);

        if (qData && qData.status === 'WAITING') {
          const { count } = await supabase
            .from('queues')
            .select('id', { count: 'exact', head: true })
            .eq('session_id', sess.id)
            .eq('status', 'WAITING')
            .lt('queue_number', targetNum);
          setAheadCount(count || 0);
        } else {
          setAheadCount(0);
        }
      }
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem('myQueueNum');
    if (saved) {
      setMyQueueNum(Number(saved));
      setLookupNum(saved);
    }
  }, []);

  // 피크타임 DB 부하 완화를 위해 5초 주기로 갱신
  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 5000);
    return () => clearInterval(timer);
  }, [myQueueNum, lookupNum]);

  const totalSelectedQty = Object.values(cart).reduce((sum, q) => sum + q, 0);

  const changeQty = (breadId: number, delta: number, maxQty: number) => {
    if (delta > 0 && totalSelectedQty >= MAX_TOTAL_QTY) {
      return alert(`피크타임 원활한 운영을 위해 1회 최대 ${MAX_TOTAL_QTY}개까지만 예약할 수 있습니다.`);
    }

    setCart((prev) => {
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

  const handleReserve = async () => {
    if (loading) return;
    if (!session || !session.is_open) return alert('현재 영업 중이 아닙니다.');

    // 30초 중복 예약 방지 쿨타임 체크
    const lastReserveTime = Number(localStorage.getItem('lastReserveTime') || 0);
    const remainSec = Math.ceil((30000 - (Date.now() - lastReserveTime)) / 1000);
    if (remainSec > 0) {
      return alert(`중복 예약을 방지하기 위해 ${remainSec}초 후에 다시 시도해 주세요.`);
    }

    const items = Object.entries(cart).map(([breadId, quantity]) => ({
      bread_id: Number(breadId),
      quantity,
    }));
    if (items.length === 0) return alert('예약할 빵을 선택해 주세요.');

    setLoading(true);
    const { data, error } = await supabase.rpc('create_reservation', {
      p_session_id: session.id,
      p_source: 'MOBILE',
      p_items: items,
    });
    setLoading(false);

    if (error) {
      alert('예약 실패: ' + error.message);
      fetchData(); // 품절 반영을 위해 즉시 재고 새로고침
    } else {
      localStorage.setItem('lastReserveTime', String(Date.now()));
      alert(`예약 완료! 대기번호는 [${data}번] 입니다.`);
      setCart({});
      setMyQueueNum(data);
      setLookupNum(String(data));
      localStorage.setItem('myQueueNum', String(data));
      fetchData();
    }
  };

  const totalPrice = breads.reduce(
    (sum, b) => sum + (cart[b.id] || 0) * b.price,
    0
  );

  return (
    <div className="min-h-screen bg-amber-50 p-4 max-w-md mx-auto font-sans text-gray-800">
      <header className="bg-amber-600 text-white p-4 rounded-2xl shadow mb-4">
        <h1 className="text-xl font-bold">갓구운 베이커리 예약</h1>
        <p className="text-xs text-amber-100 mt-0.5">
          {session ? `${session.title} (${session.is_open ? '영업중' : '영업종료'})` : '오픈 준비중'}
        </p>
      </header>

      {/* 내 대기번호 조회 */}
      <section className="bg-white p-4 rounded-2xl shadow mb-4">
        <h2 className="font-bold text-sm text-gray-600 mb-2">내 대기 순서 확인</h2>
        <div className="flex gap-2 mb-3">
          <input
            type="number"
            placeholder="대기번호 입력"
            value={lookupNum}
            onChange={(e) => setLookupNum(e.target.value)}
            className="border rounded-lg px-3 py-2 w-full text-sm"
          />
          <button
            onClick={() => {
              setMyQueueNum(Number(lookupNum));
              fetchData();
            }}
            className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm whitespace-nowrap"
          >
            조회
          </button>
        </div>

        {myQueueInfo ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-center">
            <div className="text-sm text-gray-500">대기번호</div>
            <div className="text-3xl font-extrabold text-amber-700 my-1">
              {myQueueInfo.queue_number}번
            </div>
            <div className="my-2">
              {myQueueInfo.status === 'WAITING' && (
                <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-bold">
                  대기중 (내 앞 대기: {aheadCount}팀)
                </span>
              )}
              {myQueueInfo.status === 'CALLED' && (
                <span className="bg-red-500 text-white px-3 py-1 rounded-full text-sm font-bold animate-pulse">
                  호출됨! 카운터로 와주세요
                </span>
              )}
              {myQueueInfo.status === 'COMPLETED' && (
                <span className="bg-gray-200 text-gray-700 px-3 py-1 rounded-full text-sm font-bold">
                  수령 완료
                </span>
              )}
            </div>
            <div className="text-xs text-gray-600 mt-2">
              예약 내역:{' '}
              {myQueueInfo.reservations
                ?.map((r: any) => `${r.breads?.name} ${r.quantity}개`)
                .join(', ')}
            </div>
          </div>
        ) : (
          <p className="text-xs text-gray-400 text-center">
            예약 후 발급된 대기번호로 상태를 확인할 수 있습니다.
          </p>
        )}
      </section>

      {/* 오늘의 빵 목록 및 남은 수량 / 품절 */}
      <section className="bg-white p-4 rounded-2xl shadow mb-4">
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-bold text-base">오늘의 빵 메뉴</h2>
          <span className="text-xs text-amber-700 font-semibold bg-amber-100 px-2 py-0.5 rounded">
            1인 최대 {MAX_TOTAL_QTY}개 ({totalSelectedQty}/{MAX_TOTAL_QTY})
          </span>
        </div>

        {!session || !session.is_open ? (
          <div className="text-center py-8 text-gray-400">
            현재 영업이 종료되었거나 빵 준비 중입니다.
          </div>
        ) : (
          <div className="space-y-3">
            {breads.map((bread) => {
              const isSoldOut = bread.remain_qty <= 0;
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
                          품절
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500">
                      {bread.price.toLocaleString()}원 ·{' '}
                      <span className="font-semibold text-amber-700">
                        남은 수량: {bread.remain_qty}개
                      </span>
                    </div>
                  </div>

                  {!isSoldOut && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => changeQty(bread.id, -1, bread.remain_qty)}
                        className="w-7 h-7 rounded-full bg-gray-200 font-bold"
                      >
                        -
                      </button>
                      <span className="w-5 text-center font-bold">{selected}</span>
                      <button
                        onClick={() => changeQty(bread.id, 1, bread.remain_qty)}
                        className="w-7 h-7 rounded-full bg-amber-500 text-white font-bold"
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 결제 영역 (UI만 존재, 미구현) */}
      {session?.is_open && (
        <section className="bg-white p-4 rounded-2xl shadow">
          <div className="flex justify-between text-sm mb-2">
            <span className="text-gray-500">결제 수단</span>
            <span className="font-semibold">매장 현장 결제 (결제 모듈 미구현)</span>
          </div>
          <div className="flex justify-between font-bold text-lg border-t pt-2 mb-3">
            <span>예상 결제금액</span>
            <span className="text-amber-700">{totalPrice.toLocaleString()}원</span>
          </div>
          <button
            disabled={loading}
            onClick={handleReserve}
            className="w-full bg-amber-600 hover:bg-amber-700 disabled:bg-gray-400 text-white font-bold py-3 rounded-xl shadow"
          >
            {loading ? '대기번호 발급 중... 잠시만 기다려 주세요' : '빵 예약 및 대기번호 받기'}
          </button>
        </section>
      )}
    </div>
  );
}