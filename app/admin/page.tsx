'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function AdminPage() {
    const [session, setSession] = useState<any>(null);
    const [breads, setBreads] = useState<any[]>([]);
    const [queues, setQueues] = useState<any[]>([]);

    // 저장된 영업 종료 리포트(과거 회차) 목록 및 선택된 리포트 상세
    const [closedReports, setClosedReports] = useState<any[]>([]);
    const [selectedReportId, setSelectedReportId] = useState<number | null>(null);
    const [reportDetail, setReportDetail] = useState<any>(null);

    // 새 회차 생성용 입력 상태
    const [newTitle, setNewTitle] = useState('');
    const [maxQtyLimit, setMaxQtyLimit] = useState<number>(4);

    // 현재 회차의 구매 한도 수정용 입력 상태 (사용자가 입력 중일 때 덮어쓰지 않도록 분리)
    const [editMaxQty, setEditMaxQty] = useState<string>('4');
    const [isEditingQty, setIsEditingQty] = useState(false);

    // 새 빵 메뉴 추가용 입력 상태
    const [breadName, setBreadName] = useState('');
    const [breadPrice, setBreadPrice] = useState('');
    const [breadQty, setBreadQty] = useState('');

    const fetchAdminData = async () => {
        // 1. 가장 최근 회차 조회 (id 내림차순 고정)
        const { data: sess } = await supabase
            .from('sessions')
            .select('*')
            .order('id', { ascending: false })
            .limit(1)
            .single();

        setSession(sess);

        if (sess) {
            if (!isEditingQty) {
                setEditMaxQty(String(sess.max_qty_per_person ?? 4));
            }

            const { data: breadList } = await supabase
                .from('breads')
                .select('*')
                .eq('session_id', sess.id)
                .order('id', { ascending: true });
            setBreads(breadList || []);

            const { data: queueList } = await supabase
                .from('queues')
                .select('*, reservations(quantity, breads(name, price))')
                .eq('session_id', sess.id)
                .order('queue_number', { ascending: true });
            setQueues(queueList || []);
        }

        // 2. 저장된 영업 종료 리포트 목록 조회 (정렬 순서 고정: 최신 종료순)
        const { data: pastSessions } = await supabase
            .from('sessions')
            .select('id, title, is_open, last_queue_num, max_qty_per_person, created_at')
            .eq('is_open', false)
            .order('id', { ascending: false })
            .limit(20);

        setClosedReports(pastSessions || []);
    };

    // 특정 종료 회차의 리포트 상세 내역 조회
    const loadReportDetail = async (targetSessionId: number) => {
        setSelectedReportId(targetSessionId);

        const { data: targetSess } = await supabase
            .from('sessions')
            .select('*')
            .eq('id', targetSessionId)
            .single();

        const { data: targetBreads } = await supabase
            .from('breads')
            .select('*')
            .eq('session_id', targetSessionId)
            .order('id', { ascending: true });

        const { data: targetQueues } = await supabase
            .from('queues')
            .select('*, reservations(quantity, breads(name, price))')
            .eq('session_id', targetSessionId)
            .order('queue_number', { ascending: true });

        if (targetSess) {
            const completedQueues = (targetQueues || []).filter(
                (q) => q.status === 'COMPLETED'
            );
            const totalSales = completedQueues.reduce((sum, q) => {
                const qSum = (q.reservations || []).reduce(
                    (s: number, r: any) => s + r.quantity * (r.breads?.price || 0),
                    0
                );
                return sum + qSum;
            }, 0);

            setReportDetail({
                session: targetSess,
                breads: targetBreads || [],
                queues: targetQueues || [],
                completedCount: completedQueues.length,
                totalSales,
            });
        }
    };

    // 타이머 중복 생성을 막기 위해 마운트 시 1회만 인터벌 등록
    useEffect(() => {
        fetchAdminData();
        const timer = setInterval(() => {
            fetchAdminData();
        }, 5000);
        return () => clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 1. 새 영업 회차 생성
    const handleCreateSession = async () => {
        if (!newTitle.trim()) return alert('회차 이름을 입력해 주세요.');
        const limitVal = Number(maxQtyLimit) || 4;

        const { error } = await supabase.from('sessions').insert({
            title: newTitle.trim(),
            is_open: false,
            last_queue_num: 0,
            max_qty_per_person: limitVal,
        });

        if (error) alert('회차 생성 실패: ' + error.message);
        else {
            setNewTitle('');
            setIsEditingQty(false);
            alert(`새 회차가 준비 상태로 생성되었습니다. (1인 최대 ${limitVal}개 제한)`);
            fetchAdminData();
        }
    };

    // 2. 현재 회차 1인 최대 구매 개수 수정
    const handleUpdateMaxQty = async () => {
        if (!session) return;
        const limitVal = Number(editMaxQty);
        if (limitVal < 1) return alert('최소 1개 이상으로 설정해 주세요.');

        const { error } = await supabase
            .from('sessions')
            .update({ max_qty_per_person: limitVal })
            .eq('id', session.id);

        if (error) alert('한도 변경 실패: ' + error.message);
        else {
            setIsEditingQty(false);
            alert(`1인 최대 구매 수량이 ${limitVal}개로 저장되었습니다.`);
            fetchAdminData();
        }
    };

    // 3. 영업 시작 / 마감 토글
    const handleToggleOpen = async () => {
        if (!session) return;
        const nextState = !session.is_open;
        const msg = nextState
            ? '영업을 시작(오픈)하시겠습니까?'
            : '영업을 종료(마감)하고 리포트를 저장하시겠습니까?';
        if (!confirm(msg)) return;

        const { error } = await supabase
            .from('sessions')
            .update({ is_open: nextState })
            .eq('id', session.id);

        if (error) alert('상태 변경 실패: ' + error.message);
        else {
            await fetchAdminData();
            if (!nextState) {
                loadReportDetail(session.id);
            }
        }
    };

    // 4. 빵 메뉴 추가
    const handleAddBread = async () => {
        if (!session) return alert('먼저 회차를 생성해 주세요.');
        if (!breadName.trim() || !breadPrice || !breadQty) {
            return alert('빵 이름, 가격, 수량을 모두 입력해 주세요.');
        }

        const { error } = await supabase.from('breads').insert({
            session_id: session.id,
            name: breadName.trim(),
            price: Number(breadPrice),
            total_qty: Number(breadQty),
            remain_qty: Number(breadQty),
        });

        if (error) alert('빵 등록 실패: ' + error.message);
        else {
            setBreadName('');
            setBreadPrice('');
            setBreadQty('');
            fetchAdminData();
        }
    };

    // 5. 빵 남은 수량 수동 조정
    const handleAdjustRemain = async (breadId: number, currentRemain: number, delta: number) => {
        const next = Math.max(0, currentRemain + delta);
        const { error } = await supabase
            .from('breads')
            .update({ remain_qty: next })
            .eq('id', breadId);
        if (!error) fetchAdminData();
    };

    // 6. 대기 손님 상태 변경
    const handleQueueStatus = async (queueId: number, status: string) => {
        const { error } = await supabase
            .from('queues')
            .update({ status })
            .eq('id', queueId);
        if (!error) fetchAdminData();
    };

    return (
        <div className="min-h-screen bg-gray-100 p-4 max-w-4xl mx-auto font-sans text-gray-800">
            <header className="bg-gray-900 text-white p-4 rounded-2xl shadow mb-6 flex justify-between items-center">
                <div>
                    <h1 className="text-xl font-bold">매장 운영자 관리 페이지 (/admin)</h1>
                    <p className="text-xs text-gray-400 mt-0.5">
                        회차 오픈 전 빵 메뉴와 1인 구매 수량 제한을 설정하세요.
                    </p>
                </div>
                {session && (
                    <span
                        className={`px-3 py-1 rounded-full text-xs font-bold ${session.is_open ? 'bg-green-500 text-white' : 'bg-red-500 text-white'
                            }`}
                    >
                        {session.is_open ? '현재 영업중' : '영업 준비/종료'}
                    </span>
                )}
            </header>

            {/* 1. 회차 생성 및 1인 구매 수량 제한 설정 */}
            <section className="bg-white p-5 rounded-2xl shadow mb-6">
                <h2 className="font-bold text-base mb-3">1. 영업 회차 및 구매 수량 제한 관리</h2>

                <div className="flex flex-wrap gap-2 items-center pb-4 border-b">
                    <input
                        type="text"
                        placeholder="새 회차 이름 (예: 오늘 오전 1차)"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        className="border rounded-lg px-3 py-2 text-sm flex-1 min-w-[180px]"
                    />
                    <div className="flex items-center gap-1.5 bg-gray-50 border rounded-lg px-2.5 py-1.5">
                        <span className="text-xs font-bold text-gray-600">1인 최대:</span>
                        <input
                            type="number"
                            min={1}
                            max={50}
                            value={maxQtyLimit}
                            onChange={(e) => setMaxQtyLimit(Number(e.target.value))}
                            className="border rounded px-1.5 py-0.5 w-14 text-sm text-center font-bold bg-white"
                        />
                        <span className="text-xs text-gray-600">개</span>
                    </div>
                    <button
                        onClick={handleCreateSession}
                        className="bg-gray-800 hover:bg-black text-white px-4 py-2 rounded-lg text-sm font-bold"
                    >
                        새 회차 생성
                    </button>
                </div>

                {session && (
                    <div className="mt-4 space-y-3">
                        <div className="flex flex-wrap justify-between items-center gap-2">
                            <div>
                                <span className="text-xs text-gray-500">현재 선택된 회차</span>
                                <div className="text-lg font-extrabold text-gray-900">{session.title}</div>
                            </div>
                            <button
                                onClick={handleToggleOpen}
                                className={`px-5 py-2.5 rounded-xl font-bold text-sm text-white shadow ${session.is_open
                                        ? 'bg-red-600 hover:bg-red-700'
                                        : 'bg-green-600 hover:bg-green-700'
                                    }`}
                            >
                                {session.is_open ? '영업 마감하기' : '영업 시작(오픈)하기'}
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3">
                            <div className="text-xs text-amber-900">
                                현재 적용 중인 1인 최대 구매 제한:{' '}
                                <strong className="text-sm font-extrabold">
                                    {session.max_qty_per_person ?? 4}개
                                </strong>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={editMaxQty}
                                    onFocus={() => setIsEditingQty(true)}
                                    onChange={(e) => {
                                        setIsEditingQty(true);
                                        setEditMaxQty(e.target.value);
                                    }}
                                    className="border rounded-lg px-2 py-1 w-16 text-sm text-center font-bold bg-white"
                                />
                                <span className="text-xs text-gray-600">개</span>
                                <button
                                    onClick={handleUpdateMaxQty}
                                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                                >
                                    한도 저장
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </section>

            {/* 2. 오늘의 빵 메뉴 및 재고 등록 */}
            {session && (
                <section className="bg-white p-5 rounded-2xl shadow mb-6">
                    <h2 className="font-bold text-base mb-3">2. 빵 메뉴 및 수량 설정</h2>
                    <div className="flex flex-wrap gap-2 mb-4">
                        <input
                            type="text"
                            placeholder="빵 이름 (예: 튀김소보로)"
                            value={breadName}
                            onChange={(e) => setBreadName(e.target.value)}
                            className="border rounded-lg px-3 py-2 text-sm flex-1 min-w-[140px]"
                        />
                        <input
                            type="number"
                            placeholder="가격 (원)"
                            value={breadPrice}
                            onChange={(e) => setBreadPrice(e.target.value)}
                            className="border rounded-lg px-3 py-2 text-sm w-28"
                        />
                        <input
                            type="number"
                            placeholder="준비 수량"
                            value={breadQty}
                            onChange={(e) => setBreadQty(e.target.value)}
                            className="border rounded-lg px-3 py-2 text-sm w-24"
                        />
                        <button
                            onClick={handleAddBread}
                            className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-sm font-bold"
                        >
                            빵 추가
                        </button>
                    </div>

                    <div className="space-y-2">
                        {breads.map((b) => (
                            <div
                                key={b.id}
                                className="flex justify-between items-center p-3 border rounded-xl bg-gray-50"
                            >
                                <div>
                                    <span className="font-bold">{b.name}</span>{' '}
                                    <span className="text-xs text-gray-500">({b.price.toLocaleString()}원)</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-amber-700">
                                        남은 수량: {b.remain_qty}개
                                    </span>
                                    <button
                                        onClick={() => handleAdjustRemain(b.id, b.remain_qty, -1)}
                                        className="w-7 h-7 bg-gray-200 rounded font-bold"
                                    >
                                        -
                                    </button>
                                    <button
                                        onClick={() => handleAdjustRemain(b.id, b.remain_qty, 1)}
                                        className="w-7 h-7 bg-gray-200 rounded font-bold"
                                    >
                                        +
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* 3. 실시간 대기열 및 수령 코드 대조 */}
            {session && (
                <section className="bg-white p-5 rounded-2xl shadow mb-6">
                    <h2 className="font-bold text-base mb-3">
                        3. 실시간 대기열 관리 (총 {queues.length}팀)
                    </h2>
                    <div className="space-y-2">
                        {queues.map((q) => (
                            <div
                                key={q.id}
                                className={`flex flex-wrap justify-between items-center gap-2 p-3 border rounded-xl ${q.status === 'COMPLETED' ? 'bg-gray-100 opacity-60' : 'bg-white'
                                    }`}
                            >
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-lg font-extrabold">#{q.queue_number}번</span>
                                        {q.pickup_code && (
                                            <span className="text-xs px-2 py-0.5 rounded bg-gray-800 text-amber-300 font-mono font-bold">
                                                코드: {q.pickup_code}
                                            </span>
                                        )}
                                        <span className="text-xs px-2 py-0.5 rounded bg-gray-200 text-gray-700">
                                            {q.source === 'ONSITE' ? '현장' : '모바일'}
                                        </span>
                                        <span
                                            className={`text-xs px-2 py-0.5 rounded font-bold ${q.status === 'WAITING'
                                                    ? 'bg-blue-100 text-blue-700'
                                                    : q.status === 'CALLED'
                                                        ? 'bg-red-100 text-red-700'
                                                        : 'bg-gray-200 text-gray-600'
                                                }`}
                                        >
                                            {q.status === 'WAITING'
                                                ? '대기중'
                                                : q.status === 'CALLED'
                                                    ? '호출됨'
                                                    : '수령완료'}
                                        </span>
                                    </div>
                                    <div className="text-xs text-gray-600 mt-1">
                                        {q.reservations
                                            ?.map((r: any) => `${r.breads?.name} ${r.quantity}개`)
                                            .join(', ')}
                                    </div>
                                </div>

                                <div className="flex gap-1.5">
                                    {q.status === 'WAITING' && (
                                        <button
                                            onClick={() => handleQueueStatus(q.id, 'CALLED')}
                                            className="bg-red-500 hover:bg-red-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                                        >
                                            호출
                                        </button>
                                    )}
                                    {q.status !== 'COMPLETED' && (
                                        <button
                                            onClick={() => handleQueueStatus(q.id, 'COMPLETED')}
                                            className="bg-green-600 hover:bg-green-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                                        >
                                            수령완료
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* 4. 저장된 영업 종료 리포트 (고정 정렬 및 상세 조회) */}
            <section className="bg-white p-5 rounded-2xl shadow">
                <h2 className="font-bold text-base mb-3">
                    4. 저장된 영업 종료 리포트 ({closedReports.length}건)
                </h2>

                {closedReports.length === 0 ? (
                    <p className="text-xs text-gray-400 py-3">
                        아직 종료된 영업 리포트가 없습니다.
                    </p>
                ) : (
                    <div className="flex flex-wrap gap-2 mb-4">
                        {closedReports.map((rep) => (
                            <button
                                key={rep.id}
                                onClick={() => loadReportDetail(rep.id)}
                                className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${selectedReportId === rep.id
                                        ? 'bg-gray-900 text-white border-gray-900'
                                        : 'bg-gray-50 text-gray-700 hover:bg-gray-100 border-gray-200'
                                    }`}
                            >
                                #{rep.id} {rep.title} (총 {rep.last_queue_num}팀)
                            </button>
                        ))}
                    </div>
                )}

                {reportDetail && (
                    <div className="bg-gray-50 border rounded-2xl p-4 space-y-3">
                        <div className="flex justify-between items-center border-b pb-2">
                            <div>
                                <span className="text-xs text-gray-500">리포트 상세 내역</span>
                                <h3 className="font-extrabold text-base text-gray-900">
                                    {reportDetail.session.title}
                                </h3>
                            </div>
                            <button
                                onClick={() => {
                                    setSelectedReportId(null);
                                    setReportDetail(null);
                                }}
                                className="text-xs text-gray-500 underline"
                            >
                                닫기
                            </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="bg-white p-2.5 rounded-xl border">
                                <div className="text-[11px] text-gray-500">총 대기 발급</div>
                                <div className="text-base font-extrabold text-gray-800">
                                    {reportDetail.queues.length}팀
                                </div>
                            </div>
                            <div className="bg-white p-2.5 rounded-xl border">
                                <div className="text-[11px] text-gray-500">수령 완료</div>
                                <div className="text-base font-extrabold text-green-700">
                                    {reportDetail.completedCount}팀
                                </div>
                            </div>
                            <div className="bg-white p-2.5 rounded-xl border">
                                <div className="text-[11px] text-gray-500">완료 매출 합계</div>
                                <div className="text-base font-extrabold text-amber-700">
                                    {reportDetail.totalSales.toLocaleString()}원
                                </div>
                            </div>
                        </div>

                        <div>
                            <div className="text-xs font-bold text-gray-600 mb-1.5">품목별 판매 현황</div>
                            <div className="space-y-1">
                                {reportDetail.breads.map((b: any) => {
                                    const sold = (b.total_qty ?? 0) - (b.remain_qty ?? 0);
                                    return (
                                        <div
                                            key={b.id}
                                            className="flex justify-between text-xs bg-white px-3 py-2 rounded-lg border"
                                        >
                                            <span className="font-semibold">{b.name}</span>
                                            <span>
                                                판매 <strong>{sold}개</strong> / 준비 {b.total_qty}개 (잔여 {b.remain_qty}개)
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}