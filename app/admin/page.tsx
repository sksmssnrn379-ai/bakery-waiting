'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const BREAD_PRESETS = [
    { name: '소금빵', price: 3000, onlineQty: 20, onsiteQty: 10 },
    { name: '튀김소보로', price: 2500, onlineQty: 25, onsiteQty: 15 },
    { name: '판타롱부추빵', price: 2800, onlineQty: 20, onsiteQty: 10 },
    { name: '명란바게트', price: 4500, onlineQty: 15, onsiteQty: 5 },
    { name: '크림치즈식빵', price: 5500, onlineQty: 10, onsiteQty: 5 },
];

export default function AdminPage() {
    const [session, setSession] = useState<any>(null);
    const [breads, setBreads] = useState<any[]>([]);
    const [queues, setQueues] = useState<any[]>([]);

    const [closedReports, setClosedReports] = useState<any[]>([]);
    const [selectedReportId, setSelectedReportId] = useState<number | null>(null);
    const [reportDetail, setReportDetail] = useState<any>(null);

    const [newTitle, setNewTitle] = useState('');
    const [maxQtyLimit, setMaxQtyLimit] = useState<number>(4);

    const [editMaxQty, setEditMaxQty] = useState<string>('4');
    const [isEditingQty, setIsEditingQty] = useState(false);

    // 온라인 / 현장 분리 입력 상태
    const [breadName, setBreadName] = useState('');
    const [breadPrice, setBreadPrice] = useState('');
    const [onlineQty, setOnlineQty] = useState('20');
    const [onsiteQty, setOnsiteQty] = useState('10');
    const [isAddingBread, setIsAddingBread] = useState(false);

    const fetchAdminData = async () => {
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

            if (sess.is_open) {
                const { data: queueList } = await supabase
                    .from('queues')
                    .select('*, reservations(quantity, breads(name, price))')
                    .eq('session_id', sess.id)
                    .order('queue_number', { ascending: true });
                setQueues(queueList || []);
            } else {
                setQueues([]);
            }
        }

        const { data: pastSessions } = await supabase
            .from('sessions')
            .select('id, title, is_open, last_queue_num, max_qty_per_person, created_at')
            .eq('is_open', false)
            .order('id', { ascending: false })
            .limit(20);

        setClosedReports(pastSessions || []);
    };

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

    useEffect(() => {
        fetchAdminData();
        const timer = setInterval(() => {
            fetchAdminData();
        }, 5000);
        return () => clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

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

    const handleToggleOpen = async () => {
        if (!session) return;

        if (session.is_open) {
            if (!confirm('영업을 종료(마감)하고 리포트를 저장하시겠습니까?')) return;

            const { error } = await supabase
                .from('sessions')
                .update({ is_open: false })
                .eq('id', session.id);

            if (error) alert('마감 처리 실패: ' + error.message);
            else {
                await fetchAdminData();
                loadReportDetail(session.id);
            }
            return;
        }

        if (session.last_queue_num > 0) {
            const nextTitle = prompt(
                '이전 영업의 대기 기록과 분리하기 위해 새 회차로 시작합니다.\n새 회차 이름을 입력해 주세요:',
                `${session.title} (재오픈)`
            );
            if (!nextTitle || !nextTitle.trim()) return;

            const { data: createdSess, error: createErr } = await supabase
                .from('sessions')
                .insert({
                    title: nextTitle.trim(),
                    is_open: true,
                    last_queue_num: 0,
                    max_qty_per_person: session.max_qty_per_person ?? 4,
                })
                .select()
                .single();

            if (createErr || !createdSess) {
                return alert('새 회차 시작 실패: ' + createErr?.message);
            }

            if (breads.length > 0) {
                const copiedBreads = breads.map((b) => {
                    const initOnline = b.online_remain_qty > 0 ? b.online_remain_qty : Math.ceil((b.total_qty ?? 30) * 0.7);
                    const initOnsite = b.onsite_remain_qty > 0 ? b.onsite_remain_qty : Math.floor((b.total_qty ?? 30) * 0.3);
                    const sumQty = initOnline + initOnsite;
                    return {
                        session_id: createdSess.id,
                        name: b.name,
                        price: b.price,
                        total_qty: sumQty,
                        remain_qty: sumQty,
                        online_remain_qty: initOnline,
                        onsite_remain_qty: initOnsite,
                    };
                });
                await supabase.from('breads').insert(copiedBreads);
            }

            alert(`새 회차 [${nextTitle.trim()}] 영업이 시작되었습니다! (대기번호 1번부터 새로 시작)`);
            await fetchAdminData();
        } else {
            if (!confirm('영업을 시작(오픈)하시겠습니까?')) return;

            const { error } = await supabase
                .from('sessions')
                .update({ is_open: true })
                .eq('id', session.id);

            if (error) alert('영업 시작 실패: ' + error.message);
            else await fetchAdminData();
        }
    };

    // 온라인 + 현장 분리 수량 등록
    const addBreadItem = async (name: string, price: number, onQty: number, offQty: number) => {
        if (isAddingBread) return;
        if (!session) return alert('먼저 회차를 생성해 주세요.');

        const cleanName = name.trim();
        const total = onQty + offQty;
        if (!cleanName || price < 0 || total <= 0 || onQty < 0 || offQty < 0) {
            return alert('빵 이름, 가격, 온라인/현장 수량을 올바르게 입력해 주세요.');
        }

        const alreadyExists = breads.some((b) => b.name.trim() === cleanName);
        if (alreadyExists) {
            return alert(`'${cleanName}' 메뉴는 이미 등록되어 있습니다. 아래 목록에서 수량을 조절해 주세요.`);
        }

        setIsAddingBread(true);
        const { error } = await supabase.from('breads').insert({
            session_id: session.id,
            name: cleanName,
            price,
            total_qty: total,
            remain_qty: total,
            online_remain_qty: onQty,
            onsite_remain_qty: offQty,
        });
        setIsAddingBread(false);

        if (error) {
            alert('빵 등록 실패: ' + error.message);
        } else {
            setBreadName('');
            setBreadPrice('');
            setOnlineQty('20');
            setOnsiteQty('10');
            await fetchAdminData();
        }
    };

    const handleAddBread = () => {
        if (!breadName.trim() || !breadPrice) {
            return alert('빵 이름과 가격을 입력해 주세요.');
        }
        addBreadItem(breadName, Number(breadPrice), Number(onlineQty || 0), Number(onsiteQty || 0));
    };

    const handleDeleteBread = async (breadId: number, name: string) => {
        if (!confirm(`'${name}' 메뉴를 삭제하시겠습니까?`)) return;
        const { error } = await supabase.from('breads').delete().eq('id', breadId);
        if (error) {
            alert('삭제할 수 없습니다 (이미 손님이 예약한 내역이 있는 메뉴입니다).');
        } else {
            fetchAdminData();
        }
    };

    // 경로별(ONLINE / ONSITE) 개별 재고 보충 및 차감
    const handleAdjustChannelStock = async (
        bread: any,
        channel: 'ONLINE' | 'ONSITE',
        delta: number
    ) => {
        const curOnline = bread.online_remain_qty ?? 0;
        const curOnsite = bread.onsite_remain_qty ?? 0;
        const curTotal = bread.total_qty ?? curOnline + curOnsite;

        let nextOnline = curOnline;
        let nextOnsite = curOnsite;

        if (channel === 'ONLINE') {
            nextOnline = Math.max(0, curOnline + delta);
        } else {
            nextOnsite = Math.max(0, curOnsite + delta);
        }

        const actualDiff = nextOnline + nextOnsite - (curOnline + curOnsite);
        const nextRemain = nextOnline + nextOnsite;
        const nextTotal = Math.max(0, curTotal + actualDiff);

        const { error } = await supabase
            .from('breads')
            .update({
                online_remain_qty: nextOnline,
                onsite_remain_qty: nextOnsite,
                remain_qty: nextRemain,
                total_qty: nextTotal,
            })
            .eq('id', bread.id);

        if (!error) fetchAdminData();
    };

    // 현장 재고를 온라인 재고로 즉시 전환 (총 준비 수량 변동 없음)
    const handleTransferOnsiteToOnline = async (bread: any, transferQty: number) => {
        const curOnline = bread.online_remain_qty ?? 0;
        const curOnsite = bread.onsite_remain_qty ?? 0;
        const move = Math.min(curOnsite, transferQty);
        if (move <= 0) return alert('이동할 현장 잔여 수량이 없습니다.');

        const { error } = await supabase
            .from('breads')
            .update({
                onsite_remain_qty: curOnsite - move,
                online_remain_qty: curOnline + move,
            })
            .eq('id', bread.id);

        if (!error) fetchAdminData();
    };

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
                        온라인 예약 물량과 현장 전용 물량을 분리하여 관리하세요.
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
                        type="button"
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
                                type="button"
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
                                    type="button"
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

            {/* 2. 오늘의 빵 메뉴 및 온라인/현장 분리 재고 설정 */}
            {session && (
                <section className="bg-white p-5 rounded-2xl shadow mb-6">
                    <h2 className="font-bold text-base mb-3">2. 빵 메뉴 및 온라인 / 현장 분리 수량 설정</h2>

                    <div className="mb-3">
                        <div className="text-xs font-bold text-gray-500 mb-1.5">
                            빠른 메뉴 추가 (클릭 즉시 온라인 / 현장 배분 수량으로 등록)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {BREAD_PRESETS.map((preset) => {
                                const isAdded = breads.some((b) => b.name.trim() === preset.name);
                                return (
                                    <button
                                        key={preset.name}
                                        type="button"
                                        disabled={isAdded || isAddingBread}
                                        onClick={() =>
                                            addBreadItem(
                                                preset.name,
                                                preset.price,
                                                preset.onlineQty,
                                                preset.onsiteQty
                                            )
                                        }
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${isAdded
                                                ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                                                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                                            }`}
                                    >
                                        {isAdded
                                            ? `✓ ${preset.name} 등록됨`
                                            : `+ ${preset.name} (온라인 ${preset.onlineQty} / 현장 ${preset.onsiteQty})`}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="bg-gray-50 p-3 rounded-xl border mb-4 space-y-2">
                        <div className="flex flex-wrap gap-2 items-center">
                            <input
                                type="text"
                                placeholder="빵 이름 직접 입력"
                                value={breadName}
                                onChange={(e) => setBreadName(e.target.value)}
                                className="border rounded-lg px-3 py-2 text-sm flex-1 min-w-[130px] bg-white"
                            />
                            <input
                                type="number"
                                placeholder="가격 (원)"
                                value={breadPrice}
                                onChange={(e) => setBreadPrice(e.target.value)}
                                className="border rounded-lg px-3 py-2 text-sm w-24 bg-white"
                            />
                            <div className="flex items-center gap-1 bg-blue-50 border border-blue-200 rounded-lg px-2 py-1">
                                <span className="text-[11px] font-bold text-blue-800">온라인:</span>
                                <input
                                    type="number"
                                    min={0}
                                    value={onlineQty}
                                    onChange={(e) => setOnlineQty(e.target.value)}
                                    className="border rounded px-1.5 py-0.5 w-14 text-sm text-center font-bold bg-white"
                                />
                            </div>
                            <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1">
                                <span className="text-[11px] font-bold text-emerald-800">현장:</span>
                                <input
                                    type="number"
                                    min={0}
                                    value={onsiteQty}
                                    onChange={(e) => setOnsiteQty(e.target.value)}
                                    className="border rounded px-1.5 py-0.5 w-14 text-sm text-center font-bold bg-white"
                                />
                            </div>
                            <button
                                type="button"
                                disabled={isAddingBread}
                                onClick={handleAddBread}
                                className="bg-amber-600 hover:bg-amber-700 disabled:bg-gray-400 text-white px-4 py-2 rounded-lg text-sm font-bold"
                            >
                                {isAddingBread ? '추가 중...' : '빵 추가'}
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="text-gray-500">배분 프리셋:</span>
                            {[
                                { label: '온라인 20 / 현장 10', on: 20, off: 10 },
                                { label: '온라인 30 / 현장 15', on: 30, off: 15 },
                                { label: '온라인 40 / 현장 20', on: 40, off: 20 },
                            ].map((p) => (
                                <button
                                    key={p.label}
                                    type="button"
                                    onClick={() => {
                                        setOnlineQty(String(p.on));
                                        setOnsiteQty(String(p.off));
                                    }}
                                    className="px-2 py-0.5 rounded border bg-white text-gray-700 hover:bg-gray-100 font-semibold"
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* 등록된 빵 목록 (온라인 / 현장 개별 수량 조절 및 물량 전환) */}
                    <div className="space-y-3">
                        {breads.map((b) => (
                            <div
                                key={b.id}
                                className="p-3.5 border rounded-xl bg-gray-50 space-y-2.5"
                            >
                                <div className="flex flex-wrap justify-between items-center gap-2">
                                    <div>
                                        <span className="font-bold text-base">{b.name}</span>{' '}
                                        <span className="text-xs text-gray-500">
                                            ({b.price.toLocaleString()}원)
                                        </span>
                                        <span className="text-xs text-gray-400 ml-2">
                                            총 준비 {b.total_qty}개 · 전체 잔여 {b.remain_qty}개
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => handleTransferOnsiteToOnline(b, 5)}
                                            className="text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg font-bold"
                                        >
                                            현장→온라인 5개 이동
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteBread(b.id, b.name)}
                                            className="text-xs text-red-600 hover:underline"
                                        >
                                            삭제
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {/* 온라인 재고 컨트롤 */}
                                    <div className="flex items-center justify-between bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2">
                                        <span className="text-xs font-extrabold text-blue-900">
                                            모바일 온라인: {b.online_remain_qty ?? 0}개
                                        </span>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => handleAdjustChannelStock(b, 'ONLINE', -1)}
                                                className="w-6 h-6 bg-white border rounded font-bold text-xs"
                                            >
                                                -1
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleAdjustChannelStock(b, 'ONLINE', 1)}
                                                className="w-6 h-6 bg-white border rounded font-bold text-xs"
                                            >
                                                +1
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleAdjustChannelStock(b, 'ONLINE', 10)}
                                                className="px-2 h-6 bg-blue-600 text-white rounded font-bold text-xs"
                                            >
                                                +10
                                            </button>
                                        </div>
                                    </div>

                                    {/* 현장 재고 컨트롤 */}
                                    <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
                                        <span className="text-xs font-extrabold text-emerald-900">
                                            매장 현장 전용: {b.onsite_remain_qty ?? 0}개
                                        </span>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => handleAdjustChannelStock(b, 'ONSITE', -1)}
                                                className="w-6 h-6 bg-white border rounded font-bold text-xs"
                                            >
                                                -1
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleAdjustChannelStock(b, 'ONSITE', 1)}
                                                className="w-6 h-6 bg-white border rounded font-bold text-xs"
                                            >
                                                +1
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleAdjustChannelStock(b, 'ONSITE', 10)}
                                                className="px-2 h-6 bg-emerald-600 text-white rounded font-bold text-xs"
                                            >
                                                +10
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}

                        {breads.length === 0 && (
                            <p className="text-xs text-gray-400 text-center py-4">
                                위의 빠른 메뉴 버튼을 누르거나 온라인/현장 수량을 입력해 빵을 등록해 주세요.
                            </p>
                        )}
                    </div>
                </section>
            )}

            {/* 3. 실시간 대기열 및 수령 코드 대조 (영업중일 때만 표시) */}
            {session && session.is_open && (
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
                                        <span
                                            className={`text-xs px-2 py-0.5 rounded font-bold ${q.source === 'ONSITE'
                                                    ? 'bg-emerald-100 text-emerald-800'
                                                    : 'bg-blue-100 text-blue-800'
                                                }`}
                                        >
                                            {q.source === 'ONSITE' ? '현장재고' : '온라인재고'}
                                        </span>
                                        <span
                                            className={`text-xs px-2 py-0.5 rounded font-bold ${q.status === 'WAITING'
                                                    ? 'bg-indigo-100 text-indigo-700'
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
                                            type="button"
                                            onClick={() => handleQueueStatus(q.id, 'CALLED')}
                                            className="bg-red-500 hover:bg-red-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                                        >
                                            호출
                                        </button>
                                    )}
                                    {q.status !== 'COMPLETED' && (
                                        <button
                                            type="button"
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

            {/* 4. 저장된 영업 종료 리포트 */}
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
                                type="button"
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
                                type="button"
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