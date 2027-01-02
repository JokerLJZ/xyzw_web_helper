<template>
  <n-modal
    v-model:show="visible"
    preset="card"
    title="默认阵容"
    class="default-lineup"
    :style="{ width: 'min(680px, 94vw)' }"
    :mask-closable="false"
    :closable="!submitting"
    :close-on-esc="!submitting"
    @after-leave="reset"
  >
    <div class="lineup-body">
      <div class="lineup-slots" aria-label="目标站位">
        <div v-for="(name, i) of slots" :key="name">
          <span>{{ i + 1 }} 号位</span>
          <strong>{{ name }}</strong>
        </div>
      </div>
      <div>
        先将五人升到 750 级，再依次把吕布、诸葛亮、太史慈、黄月英升到 6000
        级。已超目标的等级保留。
      </div>
      <n-alert type="warning" :show-icon="false"
        >将开包、调整阵容、消耗碎片并合成宠物。合成可能失败，已用资源无法退回。</n-alert
      >
      <details>
        <summary>查看换将、升星、科技和图鉴规则</summary>
        <div>
          正反面淬炼总次数折算白玉，含免费次数。最高者与吕布无损换将，并列时优先保留吕布。
        </div>
        <div>
          打开可直接使用的礼包，先补齐五将。红碎按吕布、诸葛亮、公孙瓒、太史慈、黄月英的顺序分配，橙碎只给貂蝉。
        </div>
        <div>
          依次升级战士、法师、射手科技，按红碎顺序觉醒五将。合成{{
            colors[petMaxColor]
          }}色及以下未锁定、未佩戴的宠物。
        </div>
        <div>
          图鉴会用其他武将的专属碎片及鱼灵升星，并领取皮肤积分和图鉴奖励。
        </div>
      </details>
      <div v-if="rows.some((row) => row.market)">
        黑市周吕布锁攻击，其余四将无锁升到 41 级，转减伤后锁定。每账号锁定预算
        {{ diamondBudget ?? "未填写" }} 金砖，每人最多转换
        {{ transformLimit ?? "未填写" }} 次。预算不足停止水晶升级。
      </div>
      <div v-if="!ready">
        正在查询 {{ rows.length + 1 }} / {{ total }}，取消不会执行培养。
      </div>
      <details
        v-for="row of rows"
        :key="row.id"
        :open="total === 1 || !!row.error"
      >
        <summary>
          {{ row.name }} ·
          {{ row.error ? "无法执行" : row.market ? "黑市周" : "跳过水晶" }}
        </summary>
        <div v-if="row.error">{{ row.error }}</div>
        <template v-else>
          <div class="lineup-levels" aria-label="按目标站位查看当前等级与星级">
            <span v-for="hero of row.lineup" :key="hero">{{ hero }}</span>
          </div>
          <div>{{ row.exchange }}</div>
          <div>
            万能红碎 {{ row.red }}，开包前补将需 {{ row.missing }} 片。万能橙碎
            {{ row.orange }}。
          </div>
          <div v-if="row.market">
            现有 {{ row.diamonds }} 金砖，{{
              row.estimate == null
                ? "暂时无法估算锁定费用"
                : "从当前水晶锁到满级预计需要 " + row.estimate + " 金砖"
            }}。
          </div>
          <div>预计开包 · {{ row.packs.join("、") || "无" }}</div>
          <details v-if="row.skipped.length">
            <summary>不开包的物品（{{ row.skipped.length }} 种）</summary>
            <div v-for="text of row.skipped" :key="text">{{ text }}</div>
          </details>
        </template>
      </details>
      <div v-if="rows.some((row) => row.market)" class="lineup-limits">
        <label
          >每账号锁定金砖上限
          <n-input-number
            v-model:value="diamondBudget"
            :min="0"
            :max="1000000"
            :precision="0"
          />
        </label>
        <label
          >每名武将最多转换次数
          <n-input-number
            v-model:value="transformLimit"
            :min="0"
            :max="20"
            :precision="0"
          />
        </label>
      </div>
      <div v-if="ready && valid.some((row) => row.market && row.estimate > 0)">
        <n-button size="small" @click="diamondBudget = maxEstimate"
          >按最高估算填入 {{ maxEstimate }} 金砖</n-button
        >
      </div>
      <div v-if="ready" aria-live="polite">
        执行 {{ valid.length }} 个账号，跳过
        {{ total - valid.length }} 个。开包后按实际库存分配。
      </div>
    </div>
    <template #footer>
      <n-space justify="end">
        <n-button :disabled="submitting" @click="close">取消</n-button>
        <n-button
          type="primary"
          :loading="submitting"
          :disabled="
            !ready ||
            !valid.length ||
            diamondBudget == null ||
            transformLimit == null
          "
          @click="confirm"
          >确认执行</n-button
        >
      </n-space>
    </template>
  </n-modal>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from "vue";
import { NAlert, NButton, NInputNumber, NModal, NSpace } from "naive-ui";

const props = defineProps({
  preview: { type: Function, required: true },
  submit: { type: Function, required: true },
});
const slots = ["公孙瓒", "黄月英", "太史慈", "吕布", "诸葛亮"];
const colors = ["", "白", "绿", "蓝", "紫", "橙", "红"];
const visible = ref(false);
const ready = ref(false);
const submitting = ref(false);
const rows = ref([]);
const total = ref(0);
const valid = computed(() => rows.value.filter((row) => row.proof));
const maxEstimate = computed(() =>
  Math.max(
    0,
    ...valid.value.filter((row) => row.market).map((row) => row.estimate ?? 0),
  ),
);
const diamondBudget = ref(0);
const transformLimit = ref(20);
const petMaxColor = ref(4);
let generation = 0;
function reset() {
  if (visible.value) return;
  generation++;
  rows.value = [];
}
function close() {
  visible.value = false;
  generation++;
}
onBeforeUnmount(close);

async function open(accounts, maxColor) {
  if (!accounts.length || visible.value || submitting.value) return;
  const request = ++generation;
  const cancelled = () => !visible.value || request !== generation;
  total.value = accounts.length;
  rows.value = [];
  diamondBudget.value = 0;
  transformLimit.value = 20;
  petMaxColor.value = maxColor ?? 4;
  ready.value = false;
  visible.value = true;
  for (const { id, name } of accounts) {
    if (cancelled()) return;
    try {
      const result = await props.preview(id, cancelled);
      if (
        !/^[a-f0-9]{64}$/.test(result?.proof) ||
        !Array.isArray(result.lineup) ||
        result.lineup.length !== slots.length ||
        !Array.isArray(result.packs) ||
        !Array.isArray(result.skipped)
      )
        throw Error("预览数据不完整");
      if (!cancelled()) rows.value.push({ ...result, id, name });
    } catch (error) {
      if (!cancelled())
        rows.value.push({ id, name, error: error.message || "查询失败" });
    }
  }
  if (!cancelled()) ready.value = true;
}

async function confirm() {
  if (submitting.value || !ready.value || !valid.value.length) return;
  submitting.value = true;
  try {
    const accepted = await props.submit({
      approvals: valid.value.map(({ id, proof }) => ({ id, proof })),
      diamondBudget: diamondBudget.value,
      transformLimit: transformLimit.value,
      petMaxColor: petMaxColor.value,
    });
    if (accepted) close();
  } finally {
    submitting.value = false;
  }
}
defineExpose({ open });
</script>

<style scoped>
.lineup-slots {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  text-align: center;
}
.lineup-slots strong {
  display: block;
}
.lineup-slots span {
  opacity: 0.78;
}
.lineup-levels {
  display: flex;
  gap: 0 12px;
  flex-wrap: wrap;
}
.lineup-body {
  display: grid;
  gap: 10px;
  max-height: min(70dvh, calc(100dvh - 168px));
  overflow-y: auto;
  overflow-wrap: anywhere;
}
.lineup-body summary {
  cursor: pointer;
  font-weight: var(--xy-type-weight-semibold, 600);
}
.lineup-body details > div {
  margin: 4px 0;
}
.lineup-limits {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
</style>
