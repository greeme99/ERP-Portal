// Admin 전용 화면 — 사용자 등록/수정/삭제 및 역할×모듈 접근권한(RBAC) 통합 관리 콘솔
// 관리자(role === "관리자") 계정으로 로그인 시 상단 헤더 [🛡️ Admin] 버튼 및 좌측 GNB에서 진입 가능하며,
// 모든 변경 사항은 EntityStore 및 백엔드 SQLite(WAL) DB(platform.user, platform.permission)에 실시간 영속화된다.

import { useState, useMemo } from "react";
import { MODULES } from "../../data/menu";
import {
  userStore,
  permStore,
  ROLES,
  PERM_LEVELS,
  PERM_STYLE,
} from "../../data/mock/platform";
import { useStore, nextId, downloadCsv, Entity } from "../../services/store";
import { useAuthz, resolvePermLevel } from "../../services/authz";
import { setCurrentUserId } from "../../services/session";

type ViewTab = "all" | "users" | "permissions";

export default function AdminConsole() {
  const authz = useAuthz();
  const users = useStore(userStore);
  const perms = useStore(permStore);

  const [activeTab, setActiveTab] = useState<ViewTab>("all");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("전체");
  const [statusFilter, setStatusFilter] = useState("전체");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [inspectUserId, setInspectUserId] = useState<string>(String(authz.user?.id ?? "U-1001"));
  const [toast, setToast] = useState<string | null>(null);

  // 신규 사용자 등록 / 기존 사용자 수정 폼 상태
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formDept, setFormDept] = useState("");
  const [formRole, setFormRole] = useState("영업");
  const [formEmail, setFormEmail] = useState("");
  const [formStatus, setFormStatus] = useState("활성");
  const [formError, setFormError] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "전체" && u.role !== roleFilter) return false;
      if (statusFilter !== "전체" && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(u.code ?? "").toLowerCase().includes(q) ||
        String(u.name ?? "").toLowerCase().includes(q) ||
        String(u.dept ?? "").toLowerCase().includes(q) ||
        String(u.email ?? "").toLowerCase().includes(q) ||
        String(u.role ?? "").toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const adminUsers = users.filter((u) => u.role === "관리자" && u.status === "활성");
  const activeUsersCount = users.filter((u) => u.status === "활성").length;
  const inspectedUser = users.find((u) => u.id === inspectUserId) ?? authz.user ?? users[0];

  // ── 관리자 권한 체크 (비관리자 계정으로 접근 시 차단 화면 및 전환 버튼 제공) ──
  if (!authz.isAdmin) {
    const firstAdmin = adminUsers[0] ?? users.find((u) => u.role === "관리자");
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-panel border border-line rounded-xl p-8 text-center space-y-4 shadow-lg">
          <div className="text-4xl">🛡️</div>
          <h1 className="text-lg font-bold text-main">관리자(Admin) 전용 화면입니다</h1>
          <p className="text-[12px] text-sub leading-relaxed">
            현재 로그인된 계정 <b className="text-main">{String(authz.user?.name ?? "-")}</b> ({String(authz.user?.dept ?? "-")} · 역할:{" "}
            <b className="text-red-500">{String(authz.user?.role ?? "-")}</b>) 은(는) Admin 사용자 등록/삭제 및 권한관리 콘솔에 접근할 수 없습니다.
          </p>
          {firstAdmin && (
            <div className="pt-2">
              <button
                onClick={() => setCurrentUserId(firstAdmin.id)}
                className="px-4 py-2 rounded-lg bg-accent text-white text-[12px] font-bold hover:opacity-90 transition-opacity"
              >
                🔑 관리자 계정 ({firstAdmin.name} · {firstAdmin.dept})으로 즉시 전환하여 열기
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── 사용자 등록 / 수정 핸들러 ──
  const openCreateModal = () => {
    const nextCodeNum =
      users.reduce((max, u) => {
        const n = Number(String(u.code ?? "").replace(/\D/g, ""));
        return Number.isFinite(n) && n < 19000 ? Math.max(max, n) : max;
      }, 10000) + 1;

    setEditingUserId(null);
    setFormCode(String(nextCodeNum));
    setFormName("");
    setFormDept("혁신기획팀");
    setFormRole("영업");
    setFormEmail("");
    setFormStatus("활성");
    setFormError(null);
    setShowUserModal(true);
  };

  const openEditModal = (u: Entity) => {
    setEditingUserId(u.id);
    setFormCode(String(u.code ?? ""));
    setFormName(String(u.name ?? ""));
    setFormDept(String(u.dept ?? ""));
    setFormRole(String(u.role ?? "영업"));
    setFormEmail(String(u.email ?? ""));
    setFormStatus(String(u.status ?? "활성"));
    setFormError(null);
    setShowUserModal(true);
  };

  const handleSaveUser = () => {
    const code = formCode.trim();
    const name = formName.trim();
    const dept = formDept.trim() || "미지정";
    const email = formEmail.trim() || `${code}@greenelec.co.kr`;

    if (!code || !name) {
      setFormError("사번과 이름은 필수 입력 항목입니다.");
      return;
    }

    const dup = users.find((u) => String(u.code) === code && u.id !== editingUserId);
    if (dup) {
      setFormError(`이미 등록된 사번입니다: ${code} (${dup.name})`);
      return;
    }

    if (editingUserId) {
      userStore.update(editingUserId, {
        code,
        name,
        dept,
        role: formRole,
        email,
        status: formStatus,
      });
      notify(`✅ 사용자 [${name} (${code})] 정보가 수정되어 SQLite DB에 반영되었습니다.`);
    } else {
      const newId = nextId("U");
      userStore.create({
        id: newId,
        code,
        name,
        dept,
        role: formRole,
        email,
        status: formStatus,
      });
      notify(`✅ 신규 사용자 [${name} (${code}) · 역할: ${formRole}] 계정이 등록되었습니다.`);
    }
    setShowUserModal(false);
  };

  // ── 사용자 삭제 핸들러 ──
  const handleDeleteUser = (u: Entity) => {
    if (u.id === authz.user?.id) {
      notify("⚠️ 현재 로그인 중인 본인의 관리자 계정은 삭제할 수 없습니다.");
      return;
    }
    if (u.role === "관리자" && adminUsers.length <= 1) {
      notify("⚠️ 최소 1명의 활성 관리자 계정은 유지되어야 합니다.");
      return;
    }
    userStore.remove([u.id]);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(u.id);
      return next;
    });
    notify(`🗑️ 사용자 [${u.name} (${u.code})] 계정이 삭제되었습니다.`);
  };

  const handleBulkDelete = () => {
    const targets = Array.from(selectedIds).filter((id) => id !== authz.user?.id);
    if (targets.length === 0) {
      notify("⚠️ 삭제할 대상을 선택해 주세요 (본인 계정 제외).");
      return;
    }
    userStore.remove(targets);
    setSelectedIds(new Set());
    notify(`🗑️ 선택한 사용자 ${targets.length}명이 일괄 삭제되었습니다.`);
  };

  const handleInlineRoleChange = (u: Entity, newRole: string) => {
    if (u.id === authz.user?.id && newRole !== "관리자" && adminUsers.length <= 1) {
      notify("⚠️ 유일한 활성 관리자의 역할은 변경할 수 없습니다.");
      return;
    }
    userStore.update(u.id, { role: newRole });
    notify(`🔐 [${u.name}]님의 역할이 '${newRole}'(으)로 즉시 변경되었습니다.`);
  };

  const handleInlineStatusToggle = (u: Entity) => {
    if (u.id === authz.user?.id) {
      notify("⚠️ 현재 로그인 중인 본인의 계정은 비활성화할 수 없습니다.");
      return;
    }
    const nextStatus = u.status === "활성" ? "비활성" : "활성";
    userStore.update(u.id, { status: nextStatus });
    notify(`🔄 [${u.name}]님의 계정 상태가 '${nextStatus}'(으)로 변경되었습니다.`);
  };

  // ── 권한 매트릭스 변경 핸들러 ──
  const setPerm = (role: string, moduleId: string, level: string) => {
    const row = perms.find((p) => p.role === role);
    if (row) {
      permStore.update(row.id, { perms: { ...row.perms, [moduleId]: level } });
      notify(`🔐 [${role}] 역할의 [${moduleId.toUpperCase()}] 모듈 권한이 '${level}'(으)로 변경되었습니다.`);
    }
  };

  const setRoleAllModules = (role: string, level: string) => {
    const row = perms.find((p) => p.role === role);
    if (!row) return;
    const nextPerms: Record<string, string> = {};
    MODULES.forEach((m) => {
      nextPerms[m.id] = level;
    });
    permStore.update(row.id, { perms: nextPerms });
    notify(`🔐 [${role}] 역할의 13개 전체 모듈 권한을 '${level}'(으)로 일괄 설정했습니다.`);
  };

  const userCountByRole = (role: string) =>
    users.filter((u) => u.role === role && u.status === "활성").length;

  const exportUsersCsv = () =>
    downloadCsv(
      "Admin_사용자계정목록.csv",
      ["ID", "사번", "이름", "부서", "역할", "이메일", "상태"],
      filteredUsers.map((u) => [u.id, u.code, u.name, u.dept, u.role, u.email, u.status])
    );

  const exportPermsCsv = () =>
    downloadCsv(
      "Admin_권한매트릭스.csv",
      ["역할", ...MODULES.map((m) => `${m.code}.${m.name}`)],
      perms.map((p) => [p.role, ...MODULES.map((m) => p.perms?.[m.id] ?? "없음")])
    );

  return (
    <div className="min-h-screen bg-surface text-ink flex flex-col">
      {/* 별도 브라우저 창 전용 상단 Admin 헤더 바 */}
      <header className="h-12 shrink-0 px-6 border-b border-line bg-panel flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="px-2 py-0.5 rounded bg-purple-600 text-white text-[11px] font-bold">
            🛡️ AX-ERP Admin Console
          </span>
          <span className="text-[12px] font-semibold text-ink">
            사용자 계정 등록·삭제 및 역할×모듈 접근권한(RBAC) 관리
          </span>
          <span className="text-[11px] text-sub hidden sm:inline">
            | SQLite(WAL) DB 실시간 동기화
          </span>
        </div>
        <div className="flex items-center gap-3 text-[12px]">
          <span className="text-sub">
            로그인 관리자: <b className="text-ink">{String(authz.user?.name)} ({String(authz.user?.dept)})</b>
          </span>
          <button
            onClick={() => {
              if (window.opener) {
                window.close();
              } else {
                window.location.href = "/";
              }
            }}
            className="px-3 py-1 rounded border border-line bg-surface hover:bg-accent-soft text-[11px] font-semibold"
          >
            ✕ 창 닫기
          </button>
        </div>
      </header>

      <div className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-4">
      {/* 상단 타이틀 및 탭 바 */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-panel border border-line rounded-xl p-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-700 text-[11px] font-bold border border-purple-200">
              🛡️ ADMIN ONLY (ADM-01)
            </span>
            <span className="text-[11px] text-sub">
              현재 관리자: <b className="text-ink">{String(authz.user?.name)} ({String(authz.user?.email)})</b>
            </span>
          </div>
          <h1 className="text-lg font-bold mt-1">Admin 사용자 등록·삭제 및 권한 통합관리</h1>
          <p className="text-[11px] text-sub">
            사내 사용자 계정 등록/삭제, 역할(Role) 부여 및 13대 ERP 모듈 접근권한(RBAC)을 한 화면에서 관리하며 SQLite(WAL) DB에 실시간 동기화합니다.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: "all", label: "📋 통합 관리 (사용자 + 권한)" },
              { id: "users", label: `👥 사용자 등록·삭제 (${users.length}명)` },
              { id: "permissions", label: `🔐 역할별 권한 매트릭스 (${ROLES.length}개 역할)` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${
                activeTab === t.id
                  ? "bg-accent text-white shadow-sm"
                  : "bg-surface border border-line text-ink hover:bg-accent-soft"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 알림 토스트 */}
      {toast && (
        <div className="p-3 rounded-lg bg-emerald-600 text-white text-[12px] font-semibold shadow flex items-center justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="px-2 font-bold">✕</button>
        </div>
      )}

      {/* KPI 카드 4종 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-panel border border-line p-3 rounded-lg">
          <div className="text-[11px] text-sub">총 등록 사용자</div>
          <div className="text-xl font-bold mt-1 font-mono text-ink">
            {users.length} <span className="text-xs font-normal text-sub">명 (활성 {activeUsersCount}명)</span>
          </div>
        </div>
        <div className="bg-panel border border-line p-3 rounded-lg border-l-4 border-l-purple-500">
          <div className="text-[11px] text-sub">활성 관리자(Admin) 계정</div>
          <div className="text-xl font-bold mt-1 font-mono text-purple-600">
            {adminUsers.length} <span className="text-xs font-normal text-sub">명</span>
          </div>
        </div>
        <div className="bg-panel border border-line p-3 rounded-lg border-l-4 border-l-blue-500">
          <div className="text-[11px] text-sub">RBAC 표준 역할(Role)</div>
          <div className="text-xl font-bold mt-1 font-mono text-blue-600">
            {ROLES.length} <span className="text-xs font-normal text-sub">개 직무 그룹</span>
          </div>
        </div>
        <div className="bg-panel border border-line p-3 rounded-lg border-l-4 border-l-emerald-500">
          <div className="text-[11px] text-sub">권한 통제 대상 ERP 모듈</div>
          <div className="text-xl font-bold mt-1 font-mono text-emerald-600">
            {MODULES.length} <span className="text-xs font-normal text-sub">개 모듈 (서버·UI 이중 검증)</span>
          </div>
        </div>
      </div>

      {/* ── 섹션 1: 사용자 계정 등록 / 수정 / 삭제 관리 ── */}
      {(activeTab === "all" || activeTab === "users") && (
        <div className="bg-panel border border-line rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2">
                <span>👥 사용자 계정 등록 · 수정 · 삭제 (platform.user)</span>
                <span className="text-[11px] font-normal text-sub">
                  역할 변경 또는 상태(활성/비활성) 토글 시 해당 사용자의 메뉴 및 API 권한이 즉시 반영됩니다.
                </span>
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={openCreateModal}
                className="px-3 py-1.5 rounded-lg bg-accent text-white text-[12px] font-bold hover:opacity-90"
              >
                + 신규 사용자 등록
              </button>
              {selectedIds.size > 0 && (
                <button
                  onClick={handleBulkDelete}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-[12px] font-bold hover:bg-red-700"
                >
                  🗑️ 선택 삭제 ({selectedIds.size}명)
                </button>
              )}
              <button
                onClick={exportUsersCsv}
                className="px-3 py-1.5 rounded-lg border border-line text-[12px] hover:bg-accent-soft"
              >
                📥 사용자 Excel
              </button>
            </div>
          </div>

          {/* 검색 및 필터 바 */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="사번, 이름, 부서, 이메일 검색…"
              className="px-3 py-1.5 rounded border border-line bg-surface text-[12px] w-64 outline-none focus:border-accent"
            />
            <span className="text-sub ml-1">역할:</span>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-2 py-1.5 rounded border border-line bg-surface text-[12px]"
            >
              <option value="전체">전체 역할</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <span className="text-sub ml-1">상태:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2 py-1.5 rounded border border-line bg-surface text-[12px]"
            >
              <option value="전체">전체 상태</option>
              <option value="활성">활성</option>
              <option value="비활성">비활성</option>
            </select>
            <span className="ml-auto text-[11px] text-sub">
              조회 결과: <b>{filteredUsers.length}</b>명
            </span>
          </div>

          {/* 사용자 테이블 */}
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="bg-surface border-b border-line text-sub text-left">
                  <th className="px-3 py-2 w-8">
                    <input
                      type="checkbox"
                      checked={
                        filteredUsers.length > 0 &&
                        filteredUsers.every((u) => selectedIds.has(u.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(new Set(filteredUsers.map((u) => u.id)));
                        } else {
                          setSelectedIds(new Set());
                        }
                      }}
                    />
                  </th>
                  <th className="px-3 py-2">ID / 사번</th>
                  <th className="px-3 py-2">이름</th>
                  <th className="px-3 py-2">소속 부서</th>
                  <th className="px-3 py-2">역할 (Role 즉시 변경)</th>
                  <th className="px-3 py-2">이메일</th>
                  <th className="px-3 py-2">상태 (클릭 토글)</th>
                  <th className="px-3 py-2 text-right">관리 액션 (수정 / 삭제 / 계정전환)</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isCurrentUser = u.id === authz.user?.id;
                  return (
                    <tr
                      key={u.id}
                      className={`border-b border-line last:border-0 hover:bg-accent-soft/50 ${
                        isCurrentUser ? "bg-purple-50/40" : ""
                      }`}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          disabled={isCurrentUser}
                          checked={selectedIds.has(u.id)}
                          onChange={(e) => {
                            const next = new Set(selectedIds);
                            if (e.target.checked) next.add(u.id);
                            else next.delete(u.id);
                            setSelectedIds(next);
                          }}
                        />
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        <span className="font-bold text-accent">{u.code}</span>{" "}
                        <span className="text-sub">({u.id})</span>
                      </td>
                      <td className="px-3 py-2 font-semibold">
                        {u.name}
                        {isCurrentUser && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">
                            현재 로그인
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-sub">{u.dept || "-"}</td>
                      <td className="px-3 py-2">
                        <select
                          value={String(u.role ?? "영업")}
                          onChange={(e) => handleInlineRoleChange(u, e.target.value)}
                          className={`px-2 py-1 rounded border border-line bg-surface text-[11px] font-semibold ${
                            u.role === "관리자" ? "text-purple-700 bg-purple-50" : "text-ink"
                          }`}
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-sub">{u.email}</td>
                      <td className="px-3 py-2">
                        <button
                          onClick={() => handleInlineStatusToggle(u)}
                          title="클릭하여 활성/비활성 전환"
                          className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors ${
                            u.status === "활성"
                              ? "bg-emerald-100 text-emerald-700 border-emerald-200 hover:bg-emerald-200"
                              : "bg-red-100 text-red-700 border-red-200 hover:bg-red-200"
                          }`}
                        >
                          {u.status}
                        </button>
                      </td>
                      <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                        <button
                          onClick={() => setInspectUserId(u.id)}
                          className="px-2 py-1 rounded border border-line bg-surface text-[11px] hover:bg-accent-soft"
                          title="이 사용자의 13개 모듈 유효 권한 점검"
                        >
                          🔍 권한점검
                        </button>
                        <button
                          onClick={() => openEditModal(u)}
                          className="px-2 py-1 rounded border border-line bg-surface text-[11px] hover:bg-accent-soft"
                        >
                          ✏️ 수정
                        </button>
                        <button
                          onClick={() => handleDeleteUser(u)}
                          disabled={isCurrentUser}
                          className="px-2 py-1 rounded border border-red-200 bg-red-50 text-red-600 text-[11px] font-semibold hover:bg-red-100 disabled:opacity-40"
                          title={isCurrentUser ? "현재 로그인된 본인 계정은 삭제할 수 없습니다" : "사용자 삭제"}
                        >
                          🗑️ 삭제
                        </button>
                        {!isCurrentUser && (
                          <button
                            onClick={() => {
                              setCurrentUserId(u.id);
                              notify(`🔑 [${u.name} (${u.role})] 계정으로 세션을 전환했습니다.`);
                            }}
                            className="px-2 py-1 rounded bg-purple-600 text-white text-[11px] font-semibold hover:bg-purple-700"
                            title="이 사용자로 즉시 로그인 전환하여 권한을 테스트합니다"
                          >
                            🔑 전환
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 선택된 사용자의 13개 모듈 유효 권한 프리뷰 바 */}
          {inspectedUser && (
            <div className="p-3 rounded-lg bg-surface border border-line space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="font-bold">
                  🔍 개인별 13개 모듈 유효 권한 점검:{" "}
                  <span className="text-accent">
                    {inspectedUser.name} ({inspectedUser.dept} · 역할: {inspectedUser.role} · 상태: {inspectedUser.status})
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-sub">점검 대상 사용자:</span>
                  <select
                    value={inspectedUser.id}
                    onChange={(e) => setInspectUserId(e.target.value)}
                    className="px-2 py-1 rounded border border-line bg-panel text-[11px]"
                  >
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role} · {u.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-13 gap-1.5 text-[11px]">
                {MODULES.map((m) => {
                  const lv = resolvePermLevel(perms, inspectedUser, m.id);
                  return (
                    <div
                      key={m.id}
                      className="p-1.5 rounded border border-line bg-panel text-center"
                    >
                      <div className="text-[10px] text-sub truncate">
                        {m.code}.{m.name}
                      </div>
                      <div className={`font-bold mt-0.5 ${PERM_STYLE[lv] ?? ""}`}>{lv}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── 섹션 2: 역할(Role) × 13개 모듈 권한 매트릭스 관리 ── */}
      {(activeTab === "all" || activeTab === "permissions") && (
        <div className="bg-panel border border-line rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold">
                🔐 역할(Role) × 13대 모듈 접근권한 매트릭스 (platform.permission)
              </h2>
              <p className="text-[11px] text-sub">
                권한 등급: <span className="text-slate-400 font-semibold">없음(메뉴 숨김·차단)</span> ·{" "}
                <span className="text-blue-500 font-semibold">조회(읽기 전용)</span> ·{" "}
                <span className="text-amber-600 font-semibold">편집(생성·수정)</span> ·{" "}
                <span className="text-emerald-600 font-semibold">승인(확정·삭제·UserExit 승인)</span>
              </p>
            </div>
            <button
              onClick={exportPermsCsv}
              className="px-3 py-1.5 rounded-lg border border-line text-[12px] hover:bg-accent-soft"
            >
              📥 권한 매트릭스 Excel
            </button>
          </div>

          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="bg-surface border-b border-line text-sub">
                  <th className="px-3 py-2 text-left sticky left-0 bg-surface z-10 min-w-[120px]">
                    역할 (활성 인원)
                  </th>
                  {MODULES.map((m) => (
                    <th
                      key={m.id}
                      className="px-2 py-2 text-center whitespace-nowrap"
                      title={`${m.code}. ${m.name} (${m.nameEn})`}
                    >
                      {m.code}
                      <br />
                      <span className="text-[10px]">{m.name.slice(0, 4)}</span>
                    </th>
                  ))}
                  <th className="px-2 py-2 text-center whitespace-nowrap">일괄 설정</th>
                </tr>
              </thead>
              <tbody>
                {perms.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0 hover:bg-accent-soft/40">
                    <td className="px-3 py-2 sticky left-0 bg-panel z-10 font-semibold">
                      <span>{p.role}</span>
                      <span className="ml-1 text-[10px] text-sub">
                        ({userCountByRole(p.role)}명)
                      </span>
                    </td>
                    {MODULES.map((m) => {
                      const val = p.perms?.[m.id] ?? "없음";
                      return (
                        <td key={m.id} className="px-1 py-1.5 text-center">
                          <select
                            value={val}
                            onChange={(e) => setPerm(p.role, m.id, e.target.value)}
                            className={`px-1 py-0.5 rounded border border-line bg-surface text-[10px] ${
                              PERM_STYLE[val] ?? ""
                            }`}
                          >
                            {PERM_LEVELS.map((lv) => (
                              <option key={lv} value={lv}>
                                {lv}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    })}
                    <td className="px-2 py-1.5 text-center whitespace-nowrap space-x-1">
                      <button
                        onClick={() => setRoleAllModules(p.role, "승인")}
                        className="px-1.5 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px] hover:bg-emerald-100"
                      >
                        전체승인
                      </button>
                      <button
                        onClick={() => setRoleAllModules(p.role, "조회")}
                        className="px-1.5 py-0.5 rounded border border-blue-200 bg-blue-50 text-blue-700 text-[10px] hover:bg-blue-100"
                      >
                        전체조회
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── 신규 사용자 등록 / 수정 모달 ── */}
      {showUserModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-panel border border-line rounded-xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-line bg-surface flex items-center justify-between">
              <h3 className="font-bold text-sm">
                {editingUserId ? "✏️ 사용자 계정 정보 및 권한 수정" : "➕ 신규 사용자 계정 등록"}
              </h3>
              <button
                onClick={() => setShowUserModal(false)}
                className="text-sub hover:text-ink px-1"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3 text-[12px]">
              {formError && (
                <div className="p-2 rounded bg-red-50 border border-red-200 text-red-600 text-[11px] font-semibold">
                  ⚠️ {formError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-sub mb-1">사번 (필수) *</label>
                  <input
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="예: 10008"
                    className="w-full px-2.5 py-1.5 rounded border border-line bg-surface outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-sub mb-1">이름 (필수) *</label>
                  <input
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="예: 홍길동"
                    className="w-full px-2.5 py-1.5 rounded border border-line bg-surface outline-none focus:border-accent"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-sub mb-1">소속 부서</label>
                  <input
                    value={formDept}
                    onChange={(e) => setFormDept(e.target.value)}
                    placeholder="예: 혁신기획팀"
                    className="w-full px-2.5 py-1.5 rounded border border-line bg-surface outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-sub mb-1">역할 (RBAC 권한 그룹)</label>
                  <select
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-line bg-surface outline-none focus:border-accent font-semibold"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-sub mb-1">이메일</label>
                  <input
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="예: user@greenelec.co.kr"
                    className="w-full px-2.5 py-1.5 rounded border border-line bg-surface outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-sub mb-1">계정 상태</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-line bg-surface outline-none focus:border-accent"
                  >
                    <option value="활성">활성 (로그인 및 권한 부여)</option>
                    <option value="비활성">비활성 (전 모듈 접근 차단)</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="px-4 py-3 border-t border-line bg-surface flex justify-end gap-2 text-[12px]">
              <button
                onClick={() => setShowUserModal(false)}
                className="px-3 py-1.5 rounded border border-line bg-panel hover:bg-accent-soft"
              >
                취소
              </button>
              <button
                onClick={handleSaveUser}
                className="px-4 py-1.5 rounded bg-accent text-white font-bold hover:opacity-90"
              >
                {editingUserId ? "수정 저장" : "사용자 등록"}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
