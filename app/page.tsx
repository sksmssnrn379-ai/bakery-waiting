'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function CustomerPage() {
  const [session, setSession] = useState<any>(null);
  const [breads, setBreads] = useState<any[]>([]);
  const [cart, setCart] = useState<{ [id: number]: number }>({});
  const [myQueueNum, setMyQueueNum] = useState<number | null>(null);
  const [lookupNum, setLookupNum] = useState('');
  const [myQueueInfo, setMyQueueInfo] = useState<any>(null);
  const [aheadCount, setAheadCount] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  const [oneTimeReceipt, setOneTimeReceipt] = useState<{
    queueNumber: number;
    pickupCode: string;
  } | null>(null);

  const [showCallModal, setShowCallModal] = useState(false);
  const prevStatusRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const maxTotalQty = session?.max_qty_per_person ?? 4;

  const unlockAudio = () => {
    try {
      const AudioContextClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!audioCtxRef.current && AudioContextClass) {
        audioCtxRef.current = new AudioContextClass();
      }
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume();
      }
    } catch {
      // 오디오 미지원 환경 무시
    }
  };

  const triggerCallAlert = () => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([300, 150, 400]);
    }

    try {
      unlockAudio();
      const ctx = audioCtxRef.current;
      if (!ctx) return;

      const playTone = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
        gain.gain.setValueAtTime(0.3, ctx.currentTime + startOffset);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          ctx.currentTime + startOffset + duration
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + startOffset);
        osc.stop(ctx.currentTime + startOffset + duration);
      };

      playTone(659.25, 0, 0.25);
      playTone(880.0, 0.22, 0.45);
    } catch {
      // 자동재생 정책 차단 시 팝업/진동으로 대체
    }
  };

  const clearQueueState = () => {
    localStorage.removeItem('myQueueNum');
    localStorage.removeItem('mySessionId');
    setMyQueueNum(null);
    setLookupNum('');
    setMyQueueInfo(null);
    setOneTimeReceipt(null);
    setAheadCount(0);
    prevStatusRef.current = null;
  };

  const fetchData = async () => {
    const { data: sess } = await supabase
      .from('sessions')
      .select('id, title, is_open, max_qty_per_person')
      .order('id', { ascending: false })
      .limit(1)
      .single();

    setSession(sess);

    if (!sess || !sess.is_open) {
      // 영업이 종료되었거나 오픈 전이면 대기 정보 초기화 및 비노출
      clearQueueState();
      setBreads([]);
      return;
    }

    // 영업중일 때: 저장된 회차 ID가 없거나 현재 회차와 다르면 이전 번호 삭제
    const savedSessionId = localStorage.getItem('mySessionId');
    if (!savedSessionId || Number(savedSessionId) !== sess.id) {
      if (localStorage.getItem('myQueueNum') || myQueueNum) {
        clearQueueState();
      }
    }

    const { data: breadList } = await supabase
      .from('breads')
      .select('id, name, price, remain_qty')
      .eq('session_id', sess.id)
      .order('id', { ascending: true });
    setBreads(breadList || []);

    const targetNum = lookupNum ? Number(lookupNum) : myQueueNum;
    if (targetNum) {
      const { data: qData } = await supabase
        .from('queues')
        .select('queue_number, status, reservations(quantity, breads(name))')
        .eq('session_id', sess.id)
        .eq('queue_number', targetNum)
        .single();

      setMyQueueInfo(qData || null);

      if (qData) {
        if (
          qData.status === 'CALLED' &&
          prevStatusRef.current !== 'CALLED'
        ) {
          setShowCallModal(true);
          triggerCallAlert();
        }
        prevStatusRef.current = qData.status;
      }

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
    } else {
      setMyQueueInfo(null);
    }
  };

  useEffect(() => {
    const savedNum = localStorage.getItem('myQueueNum');
    const savedSessionId = localStorage.getItem('mySessionId');
    // 회차 ID가 함께 저장된 유효한 기록만 초기 복원
    if (savedNum && savedSessionId) {
      setMyQueueNum(Number(savedNum));
      setLookupNum(savedNum);
    } else {
      localStorage.removeItem('myQueueNum');
      localStorage.removeItem('mySessionId');
    }
  }, []);

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myQueueNum, lookupNum]);

  const totalSelectedQty = Object.values(cart).reduce((sum, q) => sum + q, 0);

  const changeQty = (breadId: number, delta: number, maxQty: number) => {
    unlockAudio();
    if (delta > 0 && totalSelectedQty >= maxTotalQty) {
      return alert(`피크타임 원활한 운영을 위해 1회 최대 ${maxTotalQty}개까지만 예약할 수 있습니다.`);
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
    unlockAudio();
    if (loading) return;
    if (!session || !session.is_open) return alert('현재 영업 중이 아닙니다.');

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
      fetchData();
    } else {
      const issuedNum = data.queue_number;
      const issuedCode = data.pickup_code;

      localStorage.setItem('lastReserveTime', String(Date.now()));
      localStorage.setItem('myQueueNum', String(issuedNum));
      localStorage.setItem('mySessionId', String(session.id));

      prevStatusRef.current = 'WAITING';
      setCart({});
      setMyQueueNum(issuedNum);
      setLookupNum(String(issuedNum));

      setOneTimeReceipt({
        queueNumber: issuedNum,
        pickupCode: issuedCode,
      });

      alert(
        `예약 완료!\n대기번호: [${issuedNum}번]\n수령 확인 코드: [${issuedCode}]\n\n※ 이 코드는 지금 한 번만 표시되니 꼭 기억하거나 캡처해 주세요!`
      );
      fetchData();
    }
  };

  const totalPrice = breads.reduce(
    (sum, b) => sum + (cart[b.id] || 0) * b.price,
    0
  );

  return (
    <div
      onClick={unlockAudio}
      className="min-h-screen bg-amber-50 p-4 max-w-md mx-auto font-sans text-gray-800 relative"
    >
      {oneTimeReceipt && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl border-4 border-amber-500">
            <div className="inline-block bg-amber-100 text-amber-800 text-xs font-extrabold px-3 py-1 rounded-full mb-2">
              예약 완료 · 일회성 수령 코드
            </div>
            <div className="text-sm text-gray-500 mt-1">대기번호</div>
            <div className="text-4xl font-extrabold text-amber-700 mb-3">
              {oneTimeReceipt.queueNumber}번
            </div>

            <div className="bg-amber-50 border-2 border-dashed border-amber-500 rounded-xl py-3 px-4 my-3">
              <span className="text-xs text-gray-600 block mb-1">
                카운터 제시용 수령 확인 코드
              </span>
              <span className="text-3xl font-mono font-extrabold tracking-widest text-gray-900">
                {oneTimeReceipt.pickupCode}
              </span>
            </div>

            <p className="text-xs text-red-600 font-bold mb-4 leading-relaxed">
              보안을 위해 창을 닫거나 다시 조회하면 코드가 다시 표시되지 않습니다.
              <br />
              지금 화면을 캡처하거나 번호를 기억해 주세요!
            </p>
            <button
              onClick={() => setOneTimeReceipt(null)}
              className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 rounded-xl text-base shadow"
            >
              코드 확인 완료 (닫기)
            </button>
          </div>
        </div>
      )}

      {showCallModal && myQueueInfo && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl border-4 border-red-500 animate-bounce">
            <div className="inline-block bg-red-100 text-red-600 text-xs font-extrabold px-3 py-1 rounded-full mb-2">
              수령 호출 알림
            </div>
            <h2 className="text-2xl font-extrabold text-gray-900 my-3">
              {myQueueInfo.queue_number}번 손님,
              <br />
              카운터로 와주세요!
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              예약 시 발급받으신 4자리 수령 확인 코드를 직원에게 말씀해 주세요.
            </p>
            <button
              onClick={() => setShowCallModal(false)}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 rounded-xl text-base shadow"
            >
              확인했습니다
            </button>
          </div>
        </div>
      )}

      <header className="bg-amber-600 text-white p-4 rounded-2xl shadow mb-4">
        <h1 className="text-xl font-bold">갓구운 베이커리 예약</h1>
        <p className="text-xs text-amber-100 mt-0.5">
          {session ? `${session.title} (${session.is_open ? '영업중' : '영업종료'})` : '오픈 준비중'}
        </p>
      </header>

      {/* 내 대기번호 조회 (영업중일 때만 표시) */}
      {session && session.is_open && (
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
                unlockAudio();
                setOneTimeReceipt(null);
                prevStatusRef.current = null;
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

              <div className="text-[11px] text-gray-400 my-1">
                * 수령 확인 코드는 예약 직후 1회만 안내됩니다
              </div>

              <div className="my-2">
                {myQueueInfo.status === 'WAITING' && (
                  <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-bold">
                    대기중 (내 앞 대기: {aheadCount}팀)
                  </span>
                )}
                {myQueueInfo.status === 'CALLED' && (
                  <div className="space-y-1">
                    <span className="bg-red-500 text-white px-3 py-1 rounded-full text-sm font-bold animate-pulse inline-block">
                      호출됨! 카운터로 와주세요
                    </span>
                    <div>
                      <button
                        onClick={() => {
                          triggerCallAlert();
                          setShowCallModal(true);
                        }}
                        className="text-xs text-red-600 underline font-semibold mt-1"
                      >
                        호출 알림창 다시 보기
                      </button>
                    </div>
                  </div>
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
      )}

      {/* 오늘의 빵 목록 */}
      <section className="bg-white p-4 rounded-2xl shadow mb-4">
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-bold text-base">오늘의 빵 메뉴</h2>
          <span className="text-xs text-amber-700 font-semibold bg-amber-100 px-2 py-0.5 rounded">
            1인 최대 {maxTotalQty}개 ({totalSelectedQty}/{maxTotalQty})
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

      {/* 결제 영역 */}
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