'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function AdminPage() {
    const [session, setSession] = useState<any>(null);
    const [breads, setBreads] = useState<any[]>([]);
    const [queues, setQueues] = useState<any[]>([]);

    const [sessionTitle, setSessionTitle] = useState('오늘 1회차 영업');
    const [newBreads, setNewBreads] = useState([
        { name: '소금빵', price: 3500, qty: 20 },
        { name: '크루아상', price: 4200, qty: 15 },
        { name: '바게트', price: 4500, qty: 10 },
    ]);

    // 영업 중 일괄 추가할 수량 입력 상태 { [breadId]: 추가수량 }
    const [bulkAddQtys, setBulkAddQtys] = useState<{ [id: number]: number }>({});
    const [isAddingBulk, setIsAddingBulk] = useState(false);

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

            const { data: qList } = await supabase
                .from('queues')
                .select('*, reservations(quantity, bread_id, breads(name))')
                .eq('session_id', sess.id)
                .order('queue_number', { ascending: true });
            setQueues(qList || []);
        }
    };

    useEffect(() => {
        fetchData();
        const timer = setInterval(fetchData, 3000);
        return () => clearInterval(timer);
    }, []);

    // 빵 3~5종 검증 및 회차 오픈
    const handleStartSession = async () => {
        const validBreads = newBreads.filter((b) => b.name.trim() && b.qty > 0);
        if (validBreads.length < 3 || validBreads.length > 5) {
            return alert('빵 종류는 최소 3종에서 최대 5종까지 등록해야 합니다.');
        }

        const { data: createdSess, error } = await supabase
            .from('sessions')
            .insert({ title: sessionTitle, is_open: true })
            .select()
            .single();

        if (error) return alert('오픈 실패: ' + error.message);

        await supabase.from('breads').insert(
            validBreads.map((b) => ({
                session_id: createdSess.id,
                name: b.name,
                price: b.price,
                total_qty: b.qty,
                remain_qty: b.qty,
            }))
        );

        alert('영업이 시작되었습니다!');
        fetchData();
    };

    // 영업 중 빵 수량 일괄 추가
    const handleBulkAddStock = async () => {
        const targets = breads.filter((b) => (bulkAddQtys[b.id] || 0) > 0);
        if (targets.length === 0) {
            return alert('추가할 빵의 수량을 1개 이상 입력해 주세요.');
        }

        setIsAddingBulk(true);
        await Promise.all(
            targets.map((b) => {
                const addVal = bulkAddQtys[b.id] || 0;
                return supabase
                    .from('breads')
                    .update({
                        total_qty: b.total_qty + addVal,
                        remain_qty: b.remain_qty + addVal,
                    })
                    .eq('id', b.id);
            })
        );
        setIsAddingBulk(false);

        alert('입력한 빵 수량이 일괄 추가되었습니다!');
        setBulkAddQtys({});
        fetchData();
    };

    // 대기 상태 변경 (대기 -> 호출 -> 수령 완료)
    const updateStatus = async (queueId: number, nextStatus: string) => {
        await supabase.from('queues').update({ status: nextStatus }).eq('id', queueId);
        fetchData();
    };

    // 영업 종료
    const handleCloseSession = async () => {
        if (!confirm('영업을 종료하시겠습니까? 종료 후 신규 예약이 차단됩니다.')) return;
        await supabase
            .from('sessions')
            .update({ is_open: false, closed_at: new Date().toISOString() })
            .eq('id', session.id);
        fetchData();
    };

    return (
        <div className="min-h-screen bg-gray-100 p-4 max-w-4xl mx-auto font-sans text-gray-800">
            <header className="bg-gray-900 text-white p-4 rounded-2xl shadow mb-6 flex justify-between items-center">
                <div>
                    <h1 className="text-xl font-bold">운영자 전용 관리 시스템</h1>
                    <p className="text-xs text-gray-400">
                        {session
                            ? `현재 회차: ${session.title} (${session.is_open ? '영업중' : '영업종료됨'})`
                            : '진행 중인 영업 회차가 없습니다'}
                    </p>
                </div>
                {session?.is_open && (
                    <button
                        onClick={handleCloseSession}
                        className="bg-red-600 hover:bg-red-700 text-white text-xs px-4 py-2 rounded-lg font-bold"
                    >
                        영업 종료
                    </button>
                )}
            </header>

            {/* 새 회차 빵 수량 등록 (3~5종) */}
            {(!session || !session.is_open) && (
                <section className="bg-white p-5 rounded-2xl shadow mb-6 border-2 border-amber-500">
                    <h2 className="font-bold text-lg mb-3">회차 빵 수량 등록 및 영업 시작 (3~5종)</h2>
                    <input
                        type="text"
                        value={sessionTitle}
                        onChange={(e) => setSessionTitle(e.target.value)}
                        className="border rounded-lg px-3 py-2 w-full mb-3 font-semibold"
                        placeholder="회차명 (예: 2026-12-14 1회차)"
                    />
                    <div className="space-y-2 mb-4">
                        {newBreads.map((b, idx) => (
                            <div key={idx} className="flex gap-2 items-center">
                                <input
                                    type="text"
                                    value={b.name}
                                    placeholder="빵 이름"
                                    onChange={(e) => {
                                        const copy = [...newBreads];
                                        copy[idx].name = e.target.value;
                                        setNewBreads(copy);
                                    }}
                                    className="border rounded px-2 py-1.5 w-1/3 text-sm"
                                />
                                <input
                                    type="number"
                                    value={b.price}
                                    placeholder="가격"
                                    onChange={(e) => {
                                        const copy = [...newBreads];
                                        copy[idx].price = Number(e.target.value);
                                        setNewBreads(copy);
                                    }}
                                    className="border rounded px-2 py-1.5 w-1/3 text-sm"
                                />
                                <input
                                    type="number"
                                    value={b.qty}
                                    placeholder="생산 수량"
                                    onChange={(e) => {
                                        const copy = [...newBreads];
                                        copy[idx].qty = Number(e.target.value);
                                        setNewBreads(copy);
                                    }}
                                    className="border rounded px-2 py-1.5 w-1/3 text-sm"
                                />
                            </div>
                        ))}
                    </div>
                    {newBreads.length < 5 && (
                        <button
                            onClick={() =>
                                setNewBreads([...newBreads, { name: '', price: 3000, qty: 10 }])
                            }
                            className="text-xs text-blue-600 underline mb-4 block"
                        >
                            + 빵 종류 추가 (현재 {newBreads.length}종 / 최대 5종)
                        </button>
                    )}
                    <button
                        onClick={handleStartSession}
                        className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 rounded-xl"
                    >
                        빵 수량 등록 및 영업 오픈하기
                    </button>
                </section>
            )}

            {/* 영업 종료 후 정산 조회 */}
            {session && !session.is_open && (
                <section className="bg-white p-5 rounded-2xl shadow mb-6">
                    <h2 className="font-bold text-lg text-red-600 mb-3">
                        [영업 종료 리포트] {session.title}
                    </h2>
                    <h3 className="font-bold text-sm mb-2">1. 당일 빵별 예약 수량</h3>
                    <table className="w-full text-sm border mb-4 text-center">
                        <thead className="bg-gray-100">
                            <tr>
                                <th className="p-2 border">빵 이름</th>
                                <th className="p-2 border">총 등록 수량</th>
                                <th className="p-2 border">당일 예약 수량</th>
                                <th className="p-2 border">남은 수량</th>
                            </tr>
                        </thead>
                        <tbody>
                            {breads.map((b) => (
                                <tr key={b.id}>
                                    <td className="p-2 border font-semibold">{b.name}</td>
                                    <td className="p-2 border">{b.total_qty}개</td>
                                    <td className="p-2 border text-blue-600 font-bold">
                                        {b.total_qty - b.remain_qty}개
                                    </td>
                                    <td className="p-2 border">{b.remain_qty}개</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <h3 className="font-bold text-sm mb-2">2. 각 대기번호 최종 상태</h3>
                    <div className="space-y-1 text-sm">
                        {queues.map((q) => (
                            <div key={q.id} className="flex justify-between border-b py-1.5">
                                <span>
                                    <strong>#{q.queue_number}번</strong> ({q.source === 'MOBILE' ? '모바일' : '현장'}) -{' '}
                                    {q.reservations
                                        ?.map((r: any) => `${r.breads?.name} ${r.quantity}개`)
                                        .join(', ')}
                                </span>
                                <span className="font-bold">
                                    {q.status === 'WAITING'
                                        ? '대기중'
                                        : q.status === 'CALLED'
                                            ? '호출됨'
                                            : '수령완료'}
                                </span>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* 영업 중 운영자 관리 화면 */}
            {session?.is_open && (
                <div className="grid md:grid-cols-2 gap-6">
                    <section className="bg-white p-4 rounded-2xl shadow h-fit">
                        <h2 className="font-bold mb-1">실시간 빵 재고 및 수량 일괄 추가</h2>
                        <p className="text-xs text-gray-500 mb-3">
                            추가 생산된 수량을 입력한 뒤 아래 일괄 추가 버튼을 누르세요.
                        </p>
                        <div className="space-y-2.5 mb-4">
                            {breads.map((b) => (
                                <div key={b.id} className="flex justify-between items-center text-sm border-b pb-2">
                                    <div>
                                        <span className="font-semibold">{b.name}</span>
                                        <div className="text-xs text-gray-500">
                                            현재 남음: <strong className="text-amber-600">{b.remain_qty}</strong> /{' '}
                                            {b.total_qty}개 {b.remain_qty === 0 && <span className="text-red-600 font-bold">(품절)</span>}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs text-gray-400">+</span>
                                        <input
                                            type="number"
                                            min={0}
                                            placeholder="0"
                                            value={bulkAddQtys[b.id] || ''}
                                            onChange={(e) =>
                                                setBulkAddQtys({
                                                    ...bulkAddQtys,
                                                    [b.id]: Math.max(0, Number(e.target.value)),
                                                })
                                            }
                                            className="border rounded-lg w-20 px-2 py-1.5 text-center font-bold text-amber-700"
                                        />
                                        <span className="text-xs text-gray-500">개</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <button
                            disabled={isAddingBulk}
                            onClick={handleBulkAddStock}
                            className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 rounded-xl text-sm shadow"
                        >
                            {isAddingBulk ? '반영 중...' : '입력한 수량 일괄 추가하기'}
                        </button>
                    </section>

                    <section className="bg-white p-4 rounded-2xl shadow">
                        <h2 className="font-bold mb-3">통합 대기열 관리 ({queues.length}팀)</h2>
                        <div className="space-y-3 max-h-[550px] overflow-y-auto">
                            {queues.map((q) => (
                                <div
                                    key={q.id}
                                    className={`p-3 border rounded-xl ${q.status === 'COMPLETED' ? 'bg-gray-100 opacity-60' : 'bg-white'
                                        }`}
                                >
                                    <div className="flex justify-between items-center mb-1">
                                        <div className="flex items-center gap-2">
                                            <span className="text-lg font-extrabold">#{q.queue_number}번</span>
                                            <span
                                                className={`text-xs px-2 py-0.5 rounded font-bold ${q.source === 'MOBILE'
                                                        ? 'bg-purple-100 text-purple-700'
                                                        : 'bg-blue-100 text-blue-700'
                                                    }`}
                                            >
                                                {q.source === 'MOBILE' ? '모바일' : '현장'}
                                            </span>
                                        </div>
                                        <span className="text-xs font-bold px-2 py-1 rounded bg-gray-200">
                                            {q.status === 'WAITING'
                                                ? '대기중'
                                                : q.status === 'CALLED'
                                                    ? '호출됨'
                                                    : '수령완료'}
                                        </span>
                                    </div>

                                    <div className="text-xs text-gray-600 mb-2">
                                        {q.reservations
                                            ?.map((r: any) => `${r.breads?.name} ${r.quantity}개`)
                                            .join(', ')}
                                    </div>

                                    <div className="flex gap-2">
                                        {q.status === 'WAITING' && (
                                            <button
                                                onClick={() => updateStatus(q.id, 'CALLED')}
                                                className="flex-1 bg-amber-500 text-white text-xs font-bold py-1.5 rounded-lg"
                                            >
                                                호출하기 (대기 → 호출)
                                            </button>
                                        )}
                                        {q.status === 'CALLED' && (
                                            <button
                                                onClick={() => updateStatus(q.id, 'COMPLETED')}
                                                className="flex-1 bg-green-600 text-white text-xs font-bold py-1.5 rounded-lg"
                                            >
                                                수령 완료 처리 (호출 → 수령완료)
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}