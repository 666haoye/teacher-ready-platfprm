"""
阶段 2 批量生产流水线：model-studio/workflows/batch_experiments.py

按批次从 model-studio/catalog.json 读取待开发实验：
1. 使用 parallel() 并行派发 model="flash" 施工 worker，各独占 model-studio/experiments/<slug>/ 目录；
2. 由脚本亲自调用 build.mjs + verify.mjs 进行客观四重体检，未通过时自动将报错喂回同一 worker 定向自愈（最多 2 轮）；
3. 单任务严格 try/except 隔离，避免某个实验异常取消同批其他任务；
4. 汇总输出每个实验的通过状态、体积与遗留错误，供主流程按需接管精修。
"""
import json
import os
import subprocess
from pathlib import Path

ROOT = Path(WORKSPACES[0]) if WORKSPACES else Path.cwd()
CATALOG_PATH = ROOT / "model-studio" / "catalog.json"

target_batch = int(args.get("batch", 1))
only_slugs = set(args.get("slugs", [])) if isinstance(args.get("slugs"), list) else set()

catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
batch_items = [
    m for m in catalog.get("models", [])
    if (m.get("batch") == target_batch and m.get("status") != "done")
    or (only_slugs and m.get("slug") in only_slugs)
]

WORKER_SCHEMA = {
    "type": "object",
    "required": ["slug", "summary"],
    "properties": {
        "slug": {"type": "string"},
        "summary": {"type": "string"},
        "notes": {"type": "string"},
    },
}


def run_build_and_verify(slug: str):
    """客观运行 build.mjs 与 verify.mjs，返回 (ok, output_text)"""
    build = subprocess.run(
        ["node", "model-studio/scripts/build.mjs", slug],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if build.returncode != 0:
        return False, f"[build.mjs FAILED]\n{build.stdout}\n{build.stderr}".strip()

    verify = subprocess.run(
        ["node", "model-studio/scripts/verify.mjs", slug],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    out = f"{build.stdout}\n{verify.stdout}\n{verify.stderr}".strip()
    return verify.returncode == 0, out


def build_dev_prompt(exp: dict) -> str:
    slug = exp["slug"]
    is_mech = bool(exp.get("isMechanicsNoArrows"))
    visual_rule = (
        "【最高视觉红线（运动学与力学）】3D 主画布严禁使用 ArrowHelper、严禁在运动物体上叠加受力箭头、速度/加速度矢量或浮动文字标注！"
        "3D 主画布只做纯净的定性物理现象演示；所有定量轨道/受力/能量/速度曲线与数值计算全部放到独立的 2D 定量分析视图中。"
        if is_mech
        else "【视觉风格红线（电学/热学/光学）】保持纯净学术实验台纸感浅色风格（与 exp_33_capacitor_rc 一致），严禁引入任何贵州风土、蜡染、银饰或无关地标元素！"
    )

    ref = exp["curriculumRefs"][0]
    book_map = {
        "compulsory-1": "必修第一册",
        "compulsory-2": "必修第二册",
        "compulsory-3": "必修第三册",
        "selective-1": "选择性必修第一册",
        "selective-2": "选择性必修第二册",
        "selective-3": "选择性必修第三册",
    }
    book_badge = f"{book_map.get(ref['bookId'], ref['bookId'])} · 第 {ref['chapter']} 章"

    return f"""你是物理实验模型开发工程师，请严格按金标准样板开发一个全新的 3D + 2D 双视图交互物理实验。

【任务目标】
- 模型 ID：{exp['id']}
- 独占目录：model-studio/experiments/{slug}/（你只能读写此目录内的 6 个文件，严禁修改 model-studio/shared/*、models.json、local_assets_registry.json 或其他实验目录！）
- 模型名称：{exp['name']}
- 教材归属：{book_badge}
- 教学摘要：{exp['summary']}
- 知识点标签：{', '.join(exp['tags'])}
- 典型值验算要求：{exp['typicalCase']}
- 临界/极限值验算要求：{exp['limitCase']}
- 模型约定与科学边界：{'; '.join(exp['assumptions'])}

{visual_rule}

【必须先读的金标准样板（直接对齐代码结构、CSS 类名和共享积木 API）】
请先读取以下参考文件了解规范（只读不改）：
1. model-studio/experiments/exp_33_capacitor_rc/demo.json
2. model-studio/experiments/exp_33_capacitor_rc/page.html
3. model-studio/experiments/exp_33_capacitor_rc/main.js
4. model-studio/shared/math.js、model-studio/shared/plot.js、model-studio/shared/stage3d.js

【必须在 model-studio/experiments/{slug}/ 中创建的 6 个文件】
1. demo.json：含 id="{exp['id']}", slug="{slug}", name="{exp['name']}", title="{exp['name']}", book="{book_badge}", mode="hybrid", isMechanicsNoArrows={str(is_mech).lower()}
2. physics.js：纯物理计算内核（无 DOM 依赖，导出清晰的解析/数值计算函数，绝不产生 NaN）
3. physics.test.mjs：使用 node:test 与 node:assert/strict，至少包含 1 个教材典型值精确断言 + 1 个临界/极限情形断言
4. page.html：严格沿用 .lab-shell / .lab-header / .lab-back-link / .view-switch / .lab-workspace / .stage-viewport / .view-pane[data-view-pane="3d"] / .view-pane[data-view-pane="2d"] / .control-panel / .boundary-card 结构，支持 3D 场景与 2D 定量分析视图一键切换，适配 1440×900 与 390×844 双视口
5. style.css：仅放本实验专属微调样式（共享样式 theme.css 由 build.mjs 自动注入）
6. main.js：使用 ../../shared/stage3d.js 构建 3D 场景（含相机预设快捷按钮与 WebGL 降级）、使用 ../../shared/plot.js 与 SVG 构建 2D 定量视图、绑定右侧实时读数与交互滑块/预设/播放暂停复位，确保拖动核心变量直接回答教材探究问题且 3D/2D 共享状态

【验收要求】
写完 6 个文件后，请运行：
  node model-studio/scripts/build.mjs {slug}
  node model-studio/scripts/verify.mjs {slug}
确保两者都返回退出码 0（四重体检全绿、体积 <= 1.5 MB、零外部 URL、物理单测全过），然后调用 finish 返回结构化结果。
"""


async def develop_one(exp: dict):
    slug = exp["slug"]
    try:
        dev = agent(
            prompt=build_dev_prompt(exp),
            schema=WORKER_SCHEMA,
            role=f"Dev {slug}",
            workspace="inherit",
            model="flash",
        )
        res = await dev(
            f"请开始开发 {slug}（{exp['name']}），完成后运行 build.mjs 与 verify.mjs 确认通过。",
            WORKER_SCHEMA,
        )

        ok, check_out = run_build_and_verify(slug)
        retries = 0
        while not ok and retries < 2:
            retries += 1
            log(f"[{slug}] 第 {retries} 轮自愈启动...")
            res = await dev(
                f"客观体检未通过（第 {retries}/2 轮自愈），请严格根据以下报错修复 model-studio/experiments/{slug}/ 下的源码并重新通过 build.mjs 与 verify.mjs：\n\n{check_out}",
                WORKER_SCHEMA,
            )
            ok, check_out = run_build_and_verify(slug)

        del dev
        log(f"[{slug}] {'PASS' if ok else 'FAIL'} (retries={retries})")
        return {
            "id": exp["id"],
            "slug": slug,
            "name": exp["name"],
            "ok": ok,
            "retries": retries,
            "summary": res.get("summary", "") if isinstance(res, dict) else str(res),
            "check_output": check_out,
        }
    except Exception as exc:
        log(f"[{slug}] EXCEPTION: {exc}")
        return {
            "id": exp["id"],
            "slug": slug,
            "name": exp["name"],
            "ok": False,
            "retries": 0,
            "summary": "",
            "check_output": f"Worker exception: {exc}",
        }


if not batch_items:
    log(f"Batch {target_batch} 没有待开发的模型。")
    print(json.dumps({"batch": target_batch, "results": []}, ensure_ascii=False, indent=2))
else:
    phase(f"Batch {target_batch} 并行开发与四重体检（{len(batch_items)} 个模型）")
    log(f"启动 Batch {target_batch}: {[m['slug'] for m in batch_items]}")
    results = await parallel(batch_items, develop_one)

    phase(f"Batch {target_batch} 汇总结果")
    passed = [r["slug"] for r in results if r["ok"]]
    failed = [r["slug"] for r in results if not r["ok"]]
    log(f"Batch {target_batch} 完成：通过 {len(passed)}/{len(results)} -> PASS={passed}, FAIL={failed}")
    print(json.dumps({"batch": target_batch, "results": results}, ensure_ascii=False, indent=2))
