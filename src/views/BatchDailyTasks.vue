<template>
  <div class="batch-daily-tasks">
    <div class="main-layout">
      <!-- Left Column -->
      <div class="left-column">
        <!-- Header -->
        <div
          class="page-header"
          style="
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 12px;
          "
        >
          <div
            class="header-title-row"
            style="display: flex; align-items: center; gap: 16px"
          >
            <h2>批量日常任务</h2>
            <div
              class="header-info-bar"
              style="
                display: flex;
                align-items: center;
                gap: 12px;
                padding: 8px 12px;
                background-color: #f8f9fa;
                border-radius: 8px;
                border: 1px solid #e9ecef;
              "
            >
              <div style="font-size: 14px; color: #495057">
                共 {{ scheduledTasks.length }} 个定时任务
              </div>
              <div
                v-if="shortestCountdownTask"
                style="font-size: 14px; font-weight: 500; color: #1677ff"
              >
                即将执行：{{ shortestCountdownTask.task.name }} ({{
                  shortestCountdownTask.countdown.formatted
                }})
              </div>
              <div v-else style="font-size: 14px; color: #6c757d">
                暂无定时任务
              </div>
              <div class="header-info-buttons" style="display: flex; gap: 8px">
                <n-button type="primary" size="small" @click="openTaskModal">
                  新增定时任务
                </n-button>
                <n-button size="small" @click="showTasksModal = true">
                  查看定时任务
                </n-button>
                <n-button
                  size="small"
                  type="warning"
                  secondary
                  :disabled="isRunning || invalidScheduledTokenCount === 0"
                  @click="cleanupInvalidBatchTokens"
                >
                  清理无效账号
                  <span v-if="invalidScheduledTokenCount > 0">
                    ({{ invalidScheduledTokenCount }})
                  </span>
                </n-button>
                <n-button size="small" @click="exportConfig">
                  导出配置
                </n-button>
                <n-upload
                  :show-file-list="false"
                  accept=".json"
                  :custom-request="importConfig"
                >
                  <n-button size="small">导入配置</n-button>
                </n-upload>
              </div>
            </div>
          </div>
          <div
            class="header-action-bar"
            style="
              display: flex;
              align-items: center;
              gap: 12px;
              padding: 8px 12px;
              background-color: #f8f9fa;
              border-radius: 8px;
              border: 1px solid #e9ecef;
            "
          >
            <n-button
              type="primary"
              @click="startBatch"
              :disabled="isRunning || selectedTokens.length === 0"
              size="medium"
            >
              {{ isRunning ? "执行中..." : "开始执行" }}
            </n-button>
            <n-button
              @click="stopBatch"
              :disabled="!isRunning"
              type="error"
              size="medium"
            >
              停止
            </n-button>
            <n-button
              @click="openTemplateManagerModal"
              type="info"
              size="medium"
            >
              任务模板
            </n-button>
            <n-button @click="openAltSettings" type="default" size="medium">小号全局配置</n-button>
            <n-button @click="openBatchSettings" type="default" size="medium">
              <template #icon>
                <n-icon>
                  <Settings />
                </n-icon>
              </template>
              设置
            </n-button>
          </div>
        </div>

        <!-- Token Selection -->
        <n-card title="账号列表" class="token-list-card">
          <div style="margin-bottom: 16px">
            <!-- 分组管理和选择 -->
            <n-space vertical style="width: 100%">
              <!-- 分组选择部分 -->
              <div
                v-if="tokenGroups.length > 0"
                class="group-selection-section"
              >
                <div
                  style="
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 12px;
                  "
                >
                  <label style="font-weight: 500; color: #333">分组选择</label>
                  <n-button
                    size="small"
                    type="error"
                    text
                    @click="clearAllGroupSelection"
                  >
                    一键清除所有分组选择
                  </n-button>
                </div>
                <div style="display: flex; gap: 8px; flex-wrap: wrap">
                  <div
                    v-for="group in tokenGroups"
                    :key="group.id"
                    @click="toggleGroupSelection(group.id)"
                    :style="{
                      padding: '8px 12px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      backgroundColor: isGroupSelected(group.id)
                        ? group.color
                        : 'transparent',
                      border: `2px solid ${group.color}`,
                      color: isGroupSelected(group.id) ? 'white' : group.color,
                      fontWeight: isGroupSelected(group.id) ? '600' : '400',
                      transition: 'all 0.3s ease',
                      userSelect: 'none',
                    }"
                  >
                    {{ group.name }} ({{
                      getValidGroupTokenIds(group.id).length
                    }})
                  </div>
                </div>
              </div>

              <n-space align="center">
                <span>按俱乐部选择</span>
                <n-select :value="null" :options="clubSelectionOptions" placeholder="一键选择对应俱乐部账号" clearable filterable :disabled="isRunning" style="width: 300px" @update:value="selectClubAccounts" />
                <n-button size="small" :disabled="isRunning || !tokens.length" @click="batchFetchClubInfo">一键获取俱乐部信息</n-button>
              </n-space>

              <!-- 分组管理按钮 -->
              <div
                style="
                  display: flex;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <n-button
                  type="info"
                  size="small"
                  @click="showGroupManageModal = true"
                >
                  管理分组
                </n-button>
                <span
                  v-if="selectedGroups.length > 0"
                  style="font-size: 12px; color: #86909c"
                >
                  已选择 {{ selectedGroups.length }} 个分组，包含
                  {{ selectedTokens.length }} 个账号
                </span>
              </div>
            </n-space>
          </div>

          <!-- 手动顺序控制 -->
          <div class="sort-buttons" style="margin-bottom: 12px">
            <n-space align="center">
              <span style="font-size: 12px; color: #86909c">按字段重排：</span>
              <n-button-group size="small">
                <n-button
                  @click="toggleSort('name')"
                  :type="sortConfig.field === 'name' ? 'primary' : 'default'"
                >
                  名称 {{ getSortIcon("name") }}
                </n-button>
                <n-button
                  @click="toggleSort('server')"
                  :type="sortConfig.field === 'server' ? 'primary' : 'default'"
                >
                  服务器 {{ getSortIcon("server") }}
                </n-button>
                <n-button
                  @click="toggleSort('createdAt')"
                  :type="
                    sortConfig.field === 'createdAt' ? 'primary' : 'default'
                  "
                >
                  创建时间 {{ getSortIcon("createdAt") }}
                </n-button>
                <n-button
                  @click="toggleSort('lastUsed')"
                  :type="
                    sortConfig.field === 'lastUsed' ? 'primary' : 'default'
                  "
                >
                  最后使用 {{ getSortIcon("lastUsed") }}
                </n-button>
              </n-button-group>
            </n-space>
          </div>

          <n-space vertical>
            <n-checkbox
              :checked="isAllSelected"
              :indeterminate="isIndeterminate"
              @update:checked="handleSelectAll"
            >
              全选
            </n-checkbox>
            <n-checkbox-group v-model:value="selectedTokens">
              <n-grid
                :x-gap="12"
                :y-gap="8"
                cols="1 760:2"
                responsive="self"
              >
                <n-grid-item
                  v-for="(token, index) in sortedTokens"
                  :key="token.id"
                >
                  <div class="token-row">
                    <n-checkbox
                      :value="token.id"
                      :label="token.name"
                      style="flex: 1"
                    >
                      <div class="token-item">
                        <span>{{ token.name }}</span>
                        <n-tag size="small" :title="token.clubInfo ? `更新于 ${token.clubInfo.updatedAt}` : '点击一键获取俱乐部信息'">{{ token.clubInfo ? (token.clubInfo.id ? `${token.clubInfo.name}（${token.clubInfo.id}）` : '未加入俱乐部') : '俱乐部未获取' }}</n-tag>
                        <n-tag
                          size="small"
                          :type="getStatusType(token.id)"
                          style="margin-left: 8px"
                        >
                          {{ getStatusText(token.id) }}
                        </n-tag>
                        <!-- 显示token所属的分组 -->
                        <div
                          v-if="tokenStore.getTokenGroups(token.id).length > 0"
                          style="
                            margin-left: 8px;
                            display: inline-flex;
                            gap: 4px;
                            flex-wrap: wrap;
                          "
                        >
                          <n-tag
                            v-for="group in tokenStore.getTokenGroups(token.id)"
                            :key="group.id"
                            size="small"
                            :color="{ color: group.color, textColor: 'white' }"
                            style="font-size: 11px"
                          >
                            {{ group.name }}
                          </n-tag>
                        </div>
                      </div>
                    </n-checkbox>
                    <n-button
                      size="tiny"
                      circle
                      quaternary
                      :disabled="index === 0"
                      title="上移"
                      @click.stop="moveTokenOrder(token.id, -1)"
                    >
                      ↑
                    </n-button>
                    <n-button
                      size="tiny"
                      circle
                      quaternary
                      :disabled="index === sortedTokens.length - 1"
                      title="下移"
                      @click.stop="moveTokenOrder(token.id, 1)"
                    >
                      ↓
                    </n-button>
                    <n-button
                      size="tiny"
                      circle
                      @click.stop="openSettings(token)"
                    >
                      <template #icon>
                        <n-icon>
                          <Settings />
                        </n-icon>
                      </template>
                    </n-button>
                  </div>
                </n-grid-item>
              </n-grid>
            </n-checkbox-group>
          </n-space>
        </n-card>

        <!-- Batch Functions -->
        <n-card title="批量功能列表" style="margin-top: 16px">
          <n-tabs class="batch-task-tabs" type="line" animated>
            <n-tab-pane name="daily" tab="日常与领取">
              <n-space>
                <n-button
                  size="small"
                  @click="claimHangUpRewards"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  领取挂机
                </n-button>
                <n-button
                  size="small"
                  @click="batchAddHangUpTime"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键加钟
                </n-button>
                <n-button
                  size="small"
                  @click="resetBottles"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  重置罐子
                </n-button>
                <n-button
                  size="small"
                  @click="batchlingguanzi"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键领取罐子
                </n-button>
                <n-button
                  size="small"
                  @click="collection_claimfreereward"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键领取珍宝阁
                </n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="dungeon" tab="副本与挑战">
              <n-space>
                <n-button size="small" @click="batchNightmareStarOnce" :disabled="isRunning || selectedTokens.length === 0">一键星级挑战一次</n-button>
                <n-button
                  size="small"
                  @click="climbTower"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键爬塔
                </n-button>
                <n-button
                  size="small"
                  @click="batchWeirdTower"
                  :disabled="
                    isRunning ||
                    selectedTokens.length === 0 ||
                    !isWeirdTowerActivityOpen
                  "
                >
                  一键怪异塔
                </n-button>
                <n-button
                  size="small"
                  @click="batchmengjing"
                  :disabled="
                    isRunning ||
                    selectedTokens.length === 0 ||
                    !ismengjingActivityOpen
                  "
                >
                  自动梦境
                </n-button>
                <n-button
                  size="small"
                  @click="batcharenafight"
                  :disabled="
                    isRunning ||
                    selectedTokens.length === 0 ||
                    !isarenaActivityOpen
                  "
                >
                  一键竞技场战斗3次
                </n-button>
                <n-button
                  size="small"
                  @click="batchGenieSweep"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键灯神扫荡
                </n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="club" tab="俱乐部与赛事">
              <n-space>
                <n-button
                  size="small"
                  @click="batchclubsign"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键俱乐部签到
                </n-button>
                <n-button
                  size="small"
                  @click="batchSaltSignup"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键盐场报名（周六）
                </n-button>
                <n-button size="small" @click="previewSaltBattle()" :disabled="isRunning || selectedTokens.length === 0">自动盐场（一次攻击）</n-button>
                <n-button
                  size="small"
                  @click="batchCampSignup"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  自动营地报名（周日）
                </n-button>
                <n-tooltip>
                  <template #trigger>
                    <n-button
                      size="small"
                      @click="batchCampChallenge"
                      :disabled="isRunning || selectedTokens.length === 0"
                    >
                      自动营地挑战
                    </n-button>
                  </template>
                  周二至周四：低战力优先，当日累计3胜即停；普通据点连续3次未获胜后，改为挑战一次宠物。使用当前阵容，不使用挑战道具。
                </n-tooltip>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchCampfireLottery" title="按现有种火石逐次抽奖至不足一次，不购买道具、不替换奖池">篝火奇遇全量抽奖</n-button>
                <n-button size="small" @click="batchPeachSignup()" :disabled="isRunning || selectedTokens.length === 0">自动蟠桃报名（周日）</n-button>
                <n-button
                  size="small"
                  @click="batchClaimPeachTasks"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键领取蟠桃园任务
                </n-button>
                <n-button size="small" @click="showGoldenCheerModal = true" :disabled="isRunning || selectedTokens.length === 0">批量黄金天宫助威</n-button>
                <n-button
                  size="small"
                  @click="openWarGuessModal"
                  :disabled="
                    isRunning ||
                    selectedTokens.length === 0 ||
                    !isWarGuessActivityOpen
                  "
                  :title="isWarGuessActivityOpen ? '' : warGuessActivityTip"
                >
                  月赛助威
                </n-button>
                <n-popselect
                  :value="footballPick"
                  :options="footballPickOptions"
                  trigger="click"
                  @update:value="onFootballPickChange"
                >
                  <n-button
                    size="small"
                    :disabled="isRunning || selectedTokens.length === 0"
                  >
                    一键竞猜({{ footballPickLabel }})
                  </n-button>
                </n-popselect>
                <n-button
                  size="small"
                  :disabled="isRunning || selectedTokens.length === 0"
                  @click="batchApexGuess()"
                >
                  逐鹿盐山竞猜
                </n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchMatchRoom()">比赛房间关注及奖励</n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="shop" tab="商店与采购">
              <n-space>
                <n-button size="small" @click="openBlackMarketPurchaseModal" :disabled="isRunning">配置黑市采购清单</n-button>
                <n-button size="small" :disabled="isRunning" @click="showCheerShopModal = true">配置助威商店采购</n-button>
                <n-button size="small" @click="store_syncpurchaseconfig" :disabled="isRunning || selectedTokens.length === 0">同步黑市采购清单</n-button>
                <n-button
                  size="small"
                  @click="store_purchase"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键黑市采购
                </n-button>
                <n-button
                  size="small"
                  @click="legion_storebuygoods"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键购买四圣碎片
                </n-button>
                <n-button
                  size="small"
                  @click="legionStoreBuyWhiteJade"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  盐锭购买白玉
                </n-button>
                <n-button
                  size="small"
                  @click="legionStoreBuySkinCoins"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键购买俱乐部5皮肤币
                </n-button>
                <n-button size="small" :disabled="isRunning || !selectedTokens.length" @click="batchCheerShopPurchase">助威商店采购</n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="monthly" tab="月度补齐">
              <n-space>
                <n-button
                  size="small"
                  @click="batchTopUpFish"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键钓鱼补齐
                </n-button>
                <n-button
                  size="small"
                  @click="batchTopUpArena"
                  :disabled="
                    isRunning ||
                    selectedTokens.length === 0 ||
                    !isarenaActivityOpen
                  "
                >
                  一键竞技场补齐
                </n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="weekly" tab="周常与限时活动">
              <n-space>
                <n-button
                  size="small"
                  @click="batchClaimWeeklyActivityBenefit"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="查询当前周活动后，领取对应活动商店第0项免费福利；已领取时自动跳过"
                >
                  领取周活动福利
                </n-button>
                <n-button
                  size="small"
                  @click="openSmartBoxWeeklyModal"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  智能宝箱周任务
                </n-button>
                <n-button
                  size="small"
                  @click="openWeeklyTaskModal('recruit')"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  智能招募周任务
                </n-button>
                <n-button
                  size="small"
                  @click="openWeeklyTaskModal('blackMarket')"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  智能黑市周任务
                </n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchRechargeStandard">充值活动标准任务</n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="queryRechargeExchangeItems">充值活动兑换物品</n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchPhotoStandard">闲来入镜任务</n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="queryPhotoExchangeItems">闲来入镜商店兑换</n-button>
                <n-button
                  size="small"
                  @click="batchXuanwuBlessing"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键玄武赐福
                </n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="queryBlessingShopItems">赐福活动商店兑换</n-button>
                <n-button
                  size="small"
                  @click="batchClaimConsumptionRewards"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="先查询当前消耗活动，仅领取已达标且尚未领取的任务档位"
                >
                  领取消耗活动奖励
                </n-button>
                <n-button
                  size="small"
                  @click="batchUseConsumptionActivityItems"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="自动识别本期返回数量最多的普通活动道具；每个账号每次任务只执行一次，最多使用3000个"
                >
                  使用消耗活动普通道具
                </n-button>
                <n-button
                  size="small"
                  @click="skinChallenge"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键换皮闯关
                </n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="resource" tab="资源管理">
              <n-space>
                <n-button
                  size="small"
                  @click="openHelperModal('box')"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  批量开箱
                </n-button>
                <n-button
                  size="small"
                  @click="openHelperModal('pointsBox')"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  按积分开箱
                </n-button>
                <n-button
                  size="small"
                  @click="batchClaimBoxPointReward"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  领取宝箱积分
                </n-button>
                <n-button
                  size="small"
                  @click="openHelperModal('fish')"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  批量钓鱼
                </n-button>
                <n-button
                  size="small"
                  @click="openHelperModal('recruit')"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  批量招募
                </n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="growth" tab="武将与图鉴">
              <n-space>
                <n-button
                  size="small"
                  @click="openHeroLevelUpgradeModal"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  批量升级武将
                </n-button>
                <n-button
                  size="small"
                  @click="batchAutoStarBook"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  自动升星图鉴
                </n-button>
                <n-button size="small" @click="batchClaimCollectionRewards" :disabled="isRunning || selectedTokens.length === 0" title="先领取已拥有皮肤和装扮的藏品积分，再领取主题、套装和总积分等级奖励">领取藏品奖励</n-button>
                <n-button size="small" @click="batchClaimCardCollectionRewards" :disabled="isRunning || selectedTokens.length === 0" title="领取普通及彩色卡牌图鉴奖励">领取卡牌图鉴奖励</n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="formation" tab="阵容管理">
              <n-space>
                <n-button size="small" @click="batchAdjustBeginnerFormation" :disabled="isRunning || selectedTokens.length === 0" title="1号吕布2400级，2号典韦、3号黄月英、4号荀彧、5号司马懿750级，不带玩具；超过目标不降级">入门阵容</n-button>
                <n-button size="small" @click="batchEmptyFormation" :disabled="isRunning || selectedTokens.length === 0" title="仅1号位放星级最低、同星级等级最低的紫将，并卸下玩具和宠物">无将阵容</n-button>
                <n-button
                  size="small"
                  @click="batchAdjustEarlyMainLevelFormation"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  前期推图阵容
                </n-button>
                <n-button
                  size="small"
                  @click="batchAdjustMainLevelFormation"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  推图默认阵容调整
                </n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="pet" tab="宠物">
              <n-space>
                <n-button
                  size="small"
                  @click="batchClaimGachaRewards"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="按本轮扭蛋次数领取10至100次已达标且未领取的累计奖励"
                >
                  领取扭蛋奖励
                </n-button>
                <n-button size="small" @click="batchActivatePetBooks" :disabled="isRunning || selectedTokens.length === 0" title="激活已解锁但未激活的宠物图鉴，并领取未领图鉴奖励">宠物图鉴一键激活领奖</n-button>
                <n-button size="small" @click="batchMergePets" :disabled="isRunning || selectedTokens.length === 0" title="循环使用白绿蓝宠物蛋并合成腾位，跳过当前佩戴及锁定宠物；紫色及以上继承较高等级宠物">自动合成宠物</n-button>
                <n-button size="small" @click="batchEquipHighestLevelPet" :disabled="isRunning || selectedTokens.length === 0" title="优先最高品质，同品质破甲优先、其次格挡，再比较等级">佩戴优先宠物</n-button>
                <n-button
                  size="small"
                  @click="batchUpgradeAllPets"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="对当前佩戴宠物持续一键升级，直到道具不足或无法继续升级"
                >
                  升级当前佩戴宠物
                </n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="legacy" tab="功法">
              <n-space>
                <n-button
                  size="small"
                  @click="batchLegacyClaim"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  批量功法残卷领取
                </n-button>
                <n-button
                  size="small"
                  @click="batchLegacyBeginHangUp"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  批量开始探索功法
                </n-button>
                <n-button
                  size="small"
                  @click="batchLegacyClaimChargeReward"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  批量领取特权功法
                </n-button>
                <n-button
                  size="small"
                  @click="showLegacyGiftModal = true"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  批量功法残卷赠送
                </n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchLegacyFullGift">
                  全量功法残卷赠送
                </n-button>
              </n-space>
            </n-tab-pane>
            <n-tab-pane name="small-account" tab="小号任务">
              <n-space style="margin-bottom: 12px">
                <n-button size="small" type="primary" @click="openAltSettings">小号全局配置</n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchClaimClubEventRewards">领取俱乐部大事件奖励</n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchCleanupSystemMail" title="先领取附件并确认，再删除系统邮件与公告；手动执行不限星期">领取并删除系统邮件与公告</n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchUnlockStudySkins" title="按当前条件解锁已达标的大冲关皮肤，不切换装扮">一键解锁大冲关皮肤</n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchDeleteLordReports" title="只删除咸主战报，保留未领取附件">一键删除咸主战报</n-button>
              </n-space>
              <n-space>
                <n-button size="small" @click="batchAltMergeAndEquipPets" :disabled="isRunning || selectedTokens.length === 0" title="按合成最高品质设置开蛋合成，可配对的未锁定佩戴宠物会卸下参与；随后图鉴激活领奖并佩戴优先宠物">自动合成并佩戴宠物(小号专用)</n-button>
                <n-button size="small" :disabled="isRunning || selectedTokens.length === 0" @click="batchPhotoWhiteJade" title="先将勿忘我换为满天星，优先兑换白玉，剩余满天星再尽量兑换灵贝">闲来入镜兑换白玉</n-button>

                <n-button
                  size="small"
                  @click="batchUpgradeHangUpAndClaimOrderRewards"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="使用知识币升级挂机收益，并检查、领取整数关卡挂机奖励"
                >
                  挂机升级及整数奖励
                </n-button>
                <n-button
                  size="small"
                  @click="batchJoinLegion"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="俱乐部号请在小号全局配置中填写"
                >
                  批量加入俱乐部
                </n-button>
                <n-button
                  size="small"
                  @click="batchUpgradeCrystal"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="武将和属性锁定方式请在小号全局配置中选择"
                >
                  水晶升级至资源不足
                </n-button>
                <n-button
                  size="small"
                  @click="batchUpgradeEquipment"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="使用精铁一键升级小号全局配置中所选武将的全部装备"
                >
                  精铁一键升级装备
                </n-button>
                <n-button
                  size="small"
                  @click="batchAltAccountRefine"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="按小号全局配置的目标、颜色及装备数量要求执行；仅用白玉，不自动锁孔"
                >
                  小号自动洗练
                </n-button>
                <n-button size="small" @click="batchBuyRedFeatherWithPearls"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="每条60珍珠，只补齐最高星赤羽升4星所缺材料；采购后升星并给吕布佩戴">珍珠买赤羽</n-button>
                <n-button size="small" @click="batchBuyBaguaWithPearls"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="赤羽升4星材料补齐后，用剩余珍珠购买；采购后升星并给诸葛亮佩戴">珍珠买八卦鱼</n-button>
                <n-button size="small" @click="batchBuyPearlFish"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="先补赤羽升4星所需数量，再用剩余珍珠买八卦；实际采购后自动升星并佩戴">珍珠采购（赤羽优先，再买八卦）</n-button>
                <n-button
                  size="small"
                  @click="batchReplaceBestFishArtifact"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="按赤羽、焰神、其他红鱼，再按橙紫蓝品质选择最高星鱼灵"
                >
                  一键替换鱼灵
                </n-button>


                <n-button
                  size="small"
                  @click="batchUpgradeShoeToy"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="主公达到4001级后领取玩具礼包，临时上阵高星武将开放皮鞋被动并升级，结束后切回推图默认阵容"
                >
                  自动升级皮鞋玩具
                </n-button>
                <n-button size="small" @click="batchAltGenieSweep"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="魏蜀吴群可扫荡层数达到11层，且单次奖励为3个万能红将碎片后，用完现有魔毯；未达标保留魔毯">
                  灯神到达11层扫荡魔毯
                </n-button>
                <n-button
                  size="small"
                  @click="batchChallengeGroupGenie"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="自动准备固定群雄阵容，并连续挑战至失败或今日次数用完"
                >
                  自动挑战群雄灯神
                </n-button>
                <n-button
                  size="small"
                  @click="batchChallengeThreeKingdomsGenie"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="先将上阵武将升级至750级，使用最高等级玩具和宠物，魏蜀吴轮流挑战至每日次数用完"
                >
                  自动挑战魏蜀吴灯神
                </n-button>
                <n-button
                  size="small"
                  @click="batchMaxWarriorLegionTech"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="按101至114顺序，每项一次升级到当前最高等级"
                >
                  战士科技依次升满
                </n-button>
                <n-button
                  size="small"
                  @click="batchClaimAchievementRewards"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  领取成就奖励
                </n-button>
                <n-button
                  size="small"
                  @click="batchClaimMailAttachments"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="一次性领取全部系统邮件附件"
                >
                  收取邮件
                </n-button>
                <n-button
                  size="small"
                  @click="batchAwakenHeroSkills"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="按小号全局配置中选择的红将，检查条件后自动觉醒技能"
                >
                  自动技能觉醒
                </n-button>
                <n-button
                  size="small"
                  @click="batchTopUpGoldFish"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  一键金鱼杆补齐
                </n-button>
                <n-button size="small" @click="batchReleaseFeudatory" :disabled="isRunning || selectedTokens.length === 0"
                  title="释放所选账号当前全部咸臣，无论贡献和抓取时间；逐个查询确认结果">
                  一键释放咸臣
                </n-button>
                <n-button size="small" @click="batchAutoFeudatory" :disabled="isRunning || selectedTokens.length === 0"
                  title="竞技场优先、好友补位，清理观察超过48小时且零贡献的咸臣，并推送报表">
                  自动寻找咸臣
                </n-button>
                <n-button
                  size="small"
                  @click="batchCheckSaltMasters"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="查询所选账号是否有咸主，有则通过 WxPusher 汇总推送账号清单"
                >
                  查询咸主并推送
                </n-button>
                <n-button
                  size="small"
                  @click="batchPushMainLevelInfo"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  主线关卡信息获取
                </n-button>
                <n-button
                  size="small"
                  @click="confirmUpgradeLordTo6000"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  主公升级至6000级
                </n-button>
                <n-button
                  size="small"
                  @click="batchUseWarehouseItems"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  使用仓库物品
                </n-button>
                <n-button
                  size="small"
                  @click="batchExchangeXuanwuPetCookies"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="只查询一次活动道具5285，并一次性兑换全部可兑换的宠物饼干"
                >
                  玄武活动兑换宠物饼干
                </n-button>
                <n-select v-model:value="batchSettings.apexShopGoods" multiple :options="APEX_SHOP_OPTIONS" placeholder="选择竞技大厅商店商品（按商品顺序兑换）" :disabled="isRunning" style="width: 360px" />
                <n-button size="small" @click="batchApexShopExchange" :disabled="isRunning || !selectedTokens.length">竞技大厅商店全量兑换</n-button>
                <n-button
                  size="small"
                  @click="batchRedeemCodes"
                  :disabled="isRunning || selectedTokens.length === 0"
                >
                  自动兑换码
                </n-button>
                <n-button
                  size="small"
                  @click="store_discount_purchase"
                  :disabled="isRunning || selectedTokens.length === 0"
                  title="按通用折扣阈值直购，并按刷新次数继续采购，不影响游戏内采购清单"
                >
                  黑市按折扣直购
                </n-button>
              </n-space>
            </n-tab-pane>
          </n-tabs>
        </n-card>
      </div>

      <!-- Right Column - Execution Log -->
      <div class="right-column">
        <n-card class="log-card">
          <template #header>
            <div class="custom-card-header">
              <div class="card-title">
                {{
                  currentRunningTokenName
                    ? `正在执行: ${currentRunningTokenName}`
                    : "执行日志"
                }}
                <span
                  style="margin-left: 12px; font-size: 12px; color: #86909c"
                >
                  {{ logs.length }}/{{ batchSettings.maxLogEntries || 1000 }}
                </span>
              </div>
              <div class="log-header-controls">
                <n-checkbox v-model:checked="autoScrollLog" size="small">
                  自动滚动
                </n-checkbox>
                <n-checkbox v-model:checked="filterErrorsOnly" size="small">
                  只看错误
                </n-checkbox>
                <n-tag v-if="errorCount > 0" type="error" size="small">
                  {{ errorCount }} 个错误
                </n-tag>
                <n-button size="small" @click="clearLogs"> 清空日志 </n-button>
                <n-button size="small" @click="copyLogs"> 复制日志 </n-button>
              </div>
            </div>
          </template>
          <n-progress
            type="line"
            :percentage="currentProgress"
            :indicator-placement="'inside'"
            processing
          />
          <div
            class="log-container"
            ref="logContainer"
            @wheel.stop
          >
            <div class="log-content">
              <div
                v-for="(log, index) in filteredLogs"
                :key="index"
                class="log-item"
                :class="log.type"
              >
                <span class="time">{{ log.time }}</span>
                <span class="message">{{ log.message }}</span>
              </div>
            </div>
          </div>
        </n-card>
      </div>
    </div>

    <!-- Settings Modal -->
    <RechargeExchangeDialog v-model:show="rechargeExchangeOpen" :preset="true" :previews="rechargeExchangePreviews" @execute="batchRechargeExchange" />
    <RechargeExchangeDialog v-model:show="blessingShopOpen" preset title="赐福活动商店兑换" :previews="blessingShopPreviews" @execute="batchBlessingShopExchange" />
    <RechargeExchangeDialog v-model:show="photoExchangeOpen" preset title="闲来入镜商店兑换" :previews="photoExchangePreviews" @execute="batchPhotoExchange" />
    <n-modal
      v-model:show="showSettingsModal"
      preset="card"
      :title="`任务设置 - ${currentSettingsTokenName}`"
      style="width: 92%; max-width: 720px"
    >
      <div class="settings-content">
        <div class="settings-grid daily-settings-grid">
          <div class="setting-item">
            <label class="setting-label">竞技场阵容</label>
            <n-select
              v-model:value="currentSettings.arenaFormation"
              :options="formationOptions"
              size="small"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">爬塔阵容</label>
            <n-select
              v-model:value="currentSettings.towerFormation"
              :options="formationOptions"
              size="small"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">BOSS阵容</label>
            <n-select
              v-model:value="currentSettings.bossFormation"
              :options="formationOptions"
              size="small"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">BOSS次数</label>
            <n-select
              v-model:value="currentSettings.bossTimes"
              :options="bossTimesOptions"
              size="small"
            />
          </div>
          <div class="setting-switches daily-setting-switches">
            <div class="switch-row">
              <span class="switch-label">领罐子</span
              ><n-switch v-model:value="currentSettings.claimBottle" />
            </div>
            <div class="switch-row">
              <span class="switch-label">领挂机</span
              ><n-switch v-model:value="currentSettings.claimHangUp" />
            </div>
            <div class="switch-row">
              <span class="switch-label">竞技场</span
              ><n-switch v-model:value="currentSettings.arenaEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">开宝箱</span
              ><n-switch v-model:value="currentSettings.openBox" />
            </div>
            <div class="switch-row">
              <span class="switch-label">钻石宝箱+付费招募</span
              ><n-switch
                v-model:value="currentSettings.autoDiamondBoxPaidRecruit"
              />
            </div>
            <div class="switch-row">
              <span class="switch-label">领取邮件奖励</span
              ><n-switch v-model:value="currentSettings.claimEmail" />
            </div>
            <div class="switch-row"><span class="switch-label">周一星级挑战一次（保存阵容）</span><n-switch v-model:value="currentSettings.mondayNightmareStarOnce" /></div>
            <div class="switch-row">
              <span class="switch-label" title="每周二先领取附件并核对，再删除系统邮件和游戏公告">周二领取并删除系统邮件与公告</span>
              <n-switch v-model:value="currentSettings.mondayMailCleanup" />
            </div>
            <div class="switch-row">
              <span class="switch-label">黑市购买物品</span
              ><n-switch v-model:value="currentSettings.blackMarketPurchase" />
            </div>
            <div class="switch-row">
              <span
                class="switch-label"
                title="按批量设置中的折扣阈值直购，并按刷新次数继续采购，不影响游戏内采购清单"
              >黑市按折扣直购</span
              ><n-switch
                v-model:value="currentSettings.blackMarketDiscountPurchase"
              />
            </div>
            <div class="switch-row">
              <span class="switch-label">周一购买四圣碎片</span
              ><n-switch v-model:value="currentSettings.holyBeastFragmentPurchase" />
            </div>
            <div class="switch-row">
              <span class="switch-label">周一购买白玉</span
              ><n-switch v-model:value="currentSettings.whiteJadePurchase" />
            </div>
            <div class="switch-row">
              <span class="switch-label" title="仅北京时间周一；按余额和剩余额度采购">徽记采购万能碎片与盐锭采购成长脆饼</span>
              <n-switch v-model:value="currentSettings.mondayResourcePurchase" />
            </div>
            <div class="switch-row">
              <span class="switch-label" title="周一将全部助威道具用于第一支可助威队伍并领奖，周日领奖；每天预测支持人数较多的队伍（默认关闭）">逐鹿盐山助威与竞猜</span>
              <n-switch v-model:value="currentSettings.apexDailyEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">比赛房间关注及奖励</span>
              <n-switch v-model:value="currentSettings.matchRoomEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">付费招募</span
              ><n-switch v-model:value="currentSettings.payRecruit" />
            </div>
            <div class="switch-row">
              <span class="switch-label">一键答题</span
              ><n-switch v-model:value="currentSettings.studyEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label" title="仅使用吕布推层，每次挑战间隔3秒，推层结束后按清单采购；关闭时跳过梦境任务">自动梦境</span
              ><n-switch v-model:value="currentSettings.dreamEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label" title="先执行魏蜀吴，再执行群雄；会消耗升级资源和共享挑战次数">自动灯神挑战</span>
              <n-switch v-model:value="currentSettings.genieChallengeEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">一键灯神扫荡</span
              ><n-switch v-model:value="currentSettings.genieSweepEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">月度钓鱼补齐</span
              ><n-switch v-model:value="currentSettings.monthlyFishTopUpEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">月度竞技场补齐</span
              ><n-switch v-model:value="currentSettings.monthlyArenaTopUpEnable" />
            </div>
          </div>
        </div>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button type="primary" @click="saveSettings">保存设置</n-button>
        </div>
      </div>
    </n-modal>

    <!-- Task Template Modal -->
    <n-modal
      v-model:show="showTaskTemplateModal"
      preset="card"
      :title="currentTemplateId ? '编辑任务模板' : '任务模板设置'"
      style="width: 92%; max-width: 720px"
    >
      <div class="settings-content">
        <div class="settings-grid daily-settings-grid">
          <div class="setting-item daily-settings-full">
            <label class="setting-label">模板名称</label>
            <n-input
              v-model:value="currentTemplateName"
              placeholder="请输入模板名称"
              size="small"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">竞技场阵容</label>
            <n-select
              v-model:value="currentTemplate.arenaFormation"
              :options="formationOptions"
              size="small"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">爬塔阵容</label>
            <n-select
              v-model:value="currentTemplate.towerFormation"
              :options="formationOptions"
              size="small"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">BOSS阵容</label>
            <n-select
              v-model:value="currentTemplate.bossFormation"
              :options="formationOptions"
              size="small"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">BOSS次数</label>
            <n-select
              v-model:value="currentTemplate.bossTimes"
              :options="bossTimesOptions"
              size="small"
            />
          </div>
          <div class="setting-switches daily-setting-switches">
            <div class="switch-row">
              <span class="switch-label">领罐子</span
              ><n-switch v-model:value="currentTemplate.claimBottle" />
            </div>
            <div class="switch-row">
              <span class="switch-label">领挂机</span
              ><n-switch v-model:value="currentTemplate.claimHangUp" />
            </div>
            <div class="switch-row">
              <span class="switch-label">竞技场</span
              ><n-switch v-model:value="currentTemplate.arenaEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">开宝箱</span
              ><n-switch v-model:value="currentTemplate.openBox" />
            </div>
            <div class="switch-row">
              <span class="switch-label">钻石宝箱+付费招募</span
              ><n-switch
                v-model:value="currentTemplate.autoDiamondBoxPaidRecruit"
              />
            </div>
            <div class="switch-row">
              <span class="switch-label">领取邮件奖励</span
              ><n-switch v-model:value="currentTemplate.claimEmail" />
            </div>
            <div class="switch-row"><span class="switch-label">周一星级挑战一次（保存阵容）</span><n-switch v-model:value="currentTemplate.mondayNightmareStarOnce" /></div>
            <div class="switch-row">
              <span class="switch-label" title="每周二先领取附件并核对，再删除系统邮件和游戏公告">周二领取并删除系统邮件与公告</span>
              <n-switch v-model:value="currentTemplate.mondayMailCleanup" />
            </div>
            <div class="switch-row">
              <span class="switch-label">黑市购买物品</span
              ><n-switch v-model:value="currentTemplate.blackMarketPurchase" />
            </div>
            <div class="switch-row">
              <span
                class="switch-label"
                title="按批量设置中的折扣阈值直购，并按刷新次数继续采购，不影响游戏内采购清单"
              >黑市按折扣直购</span
              ><n-switch
                v-model:value="currentTemplate.blackMarketDiscountPurchase"
              />
            </div>
            <div class="switch-row">
              <span class="switch-label">周一购买四圣碎片</span
              ><n-switch v-model:value="currentTemplate.holyBeastFragmentPurchase" />
            </div>
            <div class="switch-row">
              <span class="switch-label">周一购买白玉</span
              ><n-switch v-model:value="currentTemplate.whiteJadePurchase" />
            </div>
            <div class="switch-row">
              <span class="switch-label" title="仅北京时间周一；按余额和剩余额度采购">徽记采购万能碎片与盐锭采购成长脆饼</span>
              <n-switch v-model:value="currentTemplate.mondayResourcePurchase" />
            </div>
            <div class="switch-row">
              <span class="switch-label" title="周一将全部助威道具用于第一支可助威队伍并领奖，周日领奖；每天预测支持人数较多的队伍（默认关闭）">逐鹿盐山助威与竞猜</span>
              <n-switch v-model:value="currentTemplate.apexDailyEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">比赛房间关注及奖励</span>
              <n-switch v-model:value="currentTemplate.matchRoomEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">付费招募</span
              ><n-switch v-model:value="currentTemplate.payRecruit" />
            </div>
            <div class="switch-row">
              <span class="switch-label">一键答题</span
              ><n-switch v-model:value="currentTemplate.studyEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label" title="仅使用吕布推层，每次挑战间隔3秒，推层结束后按清单采购；关闭时跳过梦境任务">自动梦境</span
              ><n-switch v-model:value="currentTemplate.dreamEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label" title="先执行魏蜀吴，再执行群雄；会消耗升级资源和共享挑战次数">自动灯神挑战</span>
              <n-switch v-model:value="currentTemplate.genieChallengeEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">一键灯神扫荡</span
              ><n-switch v-model:value="currentTemplate.genieSweepEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">月度钓鱼补齐</span
              ><n-switch v-model:value="currentTemplate.monthlyFishTopUpEnable" />
            </div>
            <div class="switch-row">
              <span class="switch-label">月度竞技场补齐</span
              ><n-switch v-model:value="currentTemplate.monthlyArenaTopUpEnable" />
            </div>
          </div>
        </div>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button
            @click="showTaskTemplateModal = false"
            style="margin-right: 12px"
            >取消</n-button
          >
          <n-button @click="saveTaskTemplate" type="primary">保存模板</n-button>
        </div>
      </div>
    </n-modal>

    <!-- Apply Template Modal -->
    <n-modal
      v-model:show="showApplyTemplateModal"
      preset="card"
      title="应用任务模板"
      style="width: 90%; max-width: 600px"
    >
      <div class="settings-content">
        <div class="settings-grid">
          <div class="setting-item">
            <label class="setting-label">选择模板</label>
            <n-select
              v-model:value="selectedTemplateId"
              :options="taskTemplates"
              label-field="name"
              value-field="id"
              placeholder="请选择要应用的模板"
              size="small"
              style="width: 100%"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">选择账号</label>

            <!-- 分组快速选择 -->
            <div
              style="
                margin-bottom: 12px;
                border-bottom: 1px solid #eee;
                padding-bottom: 8px;
              "
            >
              <div style="font-size: 12px; color: #86909c; margin-bottom: 8px">
                快速选择分组：
              </div>
              <div style="display: flex; gap: 6px; flex-wrap: wrap">
                <n-button
                  v-for="group in tokenGroups"
                  :key="group.id"
                  size="small"
                  @click="
                    () => {
                      const groupTokenIds = getValidGroupTokenIds(group.id);
                      groupTokenIds.forEach((id) => {
                        if (!selectedTokensForApply.includes(id)) {
                          selectedTokensForApply.push(id);
                        }
                      });
                    }
                  "
                  :style="{
                    borderColor: group.color,
                    color: group.color,
                  }"
                  ghost
                >
                  {{ group.name }}
                </n-button>
                <div
                  v-if="tokenGroups.length === 0"
                  style="font-size: 12px; color: #ccc"
                >
                  暂无分组
                </div>
              </div>
            </div>

            <n-checkbox
              :checked="isAllSelectedForApply"
              :indeterminate="isIndeterminateForApply"
              @update:checked="handleSelectAllForApply"
            >
              全选
            </n-checkbox>
            <n-checkbox-group
              v-model:value="selectedTokensForApply"
              style="margin-top: 8px"
            >
              <n-grid :cols="2" :x-gap="12" :y-gap="8">
                <n-grid-item v-for="token in sortedTokens" :key="token.id">
                  <n-checkbox :value="token.id">{{ token.name }}</n-checkbox>
                </n-grid-item>
              </n-grid>
            </n-checkbox-group>
          </div>
        </div>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button @click="showApplyTemplateModal = false">取消</n-button>
          <n-button
            @click="applyTemplate"
            type="success"
            :disabled="
              !selectedTemplateId || selectedTokensForApply.length === 0
            "
            >应用模板</n-button
          >
        </div>
      </div>
    </n-modal>

    <!-- Template Manager Modal -->
    <n-modal
      v-model:show="showTemplateManagerModal"
      preset="card"
      title="任务模板管理"
      style="width: 90%; max-width: 800px"
    >
      <div class="settings-content">
        <div
          class="modal-header-actions"
          style="
            margin-bottom: 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
          "
        >
          <div>
            <n-button type="primary" @click="openNewTemplateModal"
              >新增模板</n-button
            >
            <n-button
              @click="openApplyTemplateModal"
              type="success"
              style="margin-left: 8px"
              >应用模板</n-button
            >
            <n-button
              @click="openAccountTemplateModal"
              type="info"
              style="margin-left: 8px"
              >查看账号模板引用</n-button
            >
          </div>
          <n-input placeholder="搜索模板" size="small" style="width: 200px" />
        </div>

        <!-- Template List -->
        <div
          class="template-list"
          style="max-height: 400px; overflow-y: auto; margin-bottom: 16px"
        >
          <n-card
            v-for="template in filteredTaskTemplates"
            :key="template.id"
            size="small"
            style="margin-bottom: 12px"
          >
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
              "
            >
              <div>
                <h4 style="margin: 0; margin-bottom: 8px">
                  {{ template.name }}
                </h4>
                <div style="font-size: 12px; color: #86909c">
                  创建时间: {{ new Date(template.createdAt).toLocaleString() }}
                  <span v-if="template.updatedAt"
                    >, 更新时间:
                    {{ new Date(template.updatedAt).toLocaleString() }}</span
                  >
                </div>
              </div>
              <div style="display: flex; gap: 8px">
                <n-button size="small" @click="openEditTemplateModal(template)"
                  >编辑</n-button
                >
                <n-button
                  size="small"
                  type="error"
                  @click="deleteTaskTemplate(template.id)"
                  >删除</n-button
                >
              </div>
            </div>
          </n-card>
          <div
            v-if="filteredTaskTemplates.length === 0"
            style="text-align: center; padding: 24px; color: #86909c"
          >
            暂无模板
          </div>
        </div>

        <!-- Actions -->
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button @click="showTemplateManagerModal = false">关闭</n-button>
        </div>
      </div>
    </n-modal>

    <!-- Account Template References Modal -->
    <n-modal
      v-model:show="showAccountTemplateModal"
      preset="card"
      title="账号模板引用查看"
      style="width: 90%; max-width: 800px"
    >
      <div class="settings-content">
        <div
          class="modal-header-actions"
          style="
            margin-bottom: 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
          "
        >
          <div>
            <span>共 {{ filteredAccountTemplates.length }} 个账号</span>
          </div>
          <div style="display: flex; gap: 8px; align-items: center">
            <label style="font-size: 12px; color: #86909c">按模板筛选:</label>
            <n-select
              v-model:value="selectedTemplateForFilter"
              :options="taskTemplates"
              label-field="name"
              value-field="id"
              placeholder="全部模板"
              size="small"
              @update:value="filterAccountTemplates"
              style="width: 180px"
            />
          </div>
        </div>

        <!-- Account Template List -->
        <div
          class="account-template-list"
          style="max-height: 400px; overflow-y: auto; margin-bottom: 16px"
        >
          <n-card
            v-for="item in filteredAccountTemplates"
            :key="item.tokenId"
            size="small"
            style="margin-bottom: 12px"
          >
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
              "
            >
              <div>
                <h4 style="margin: 0; margin-bottom: 4px">
                  {{ item.tokenName }}
                </h4>
              </div>
              <div>
                <n-tag
                  :type="item.templateId ? 'success' : 'default'"
                  size="small"
                >
                  {{ item.templateName }}
                </n-tag>
              </div>
            </div>
          </n-card>
          <div
            v-if="filteredAccountTemplates.length === 0"
            style="text-align: center; padding: 24px; color: #86909c"
          >
            暂无账号数据
          </div>
        </div>

        <!-- Actions -->
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button @click="showAccountTemplateModal = false">关闭</n-button>
        </div>
      </div>
    </n-modal>

    <!-- Legacy Gift Modal -->
    <n-modal
      v-model:show="showLegacyGiftModal"
      preset="card"
      title="批量功法残卷赠送"
      style="width: 90%; max-width: 600px"
    >
      <div class="settings-content">
        <div class="settings-grid">
          <!-- 接收者ID输入 -->
          <div class="setting-item">
            <label class="setting-label">接收者ID</label>
            <n-space>
              <n-input-number
                v-model:value="recipientIdInput"
                placeholder="ID"
                :show-button="false"
                @update:value="clearRecipientError"
                style="width: 180px"
              />
              <n-input
                v-model:value="securityPassword"
                placeholder="请输入安全密码"
                type="password"
                @input="clearRecipientError"
                style="width: 180px"
              />
              <n-button
                type="primary"
                @click="queryRecipientInfo"
                :disabled="
                  !recipientIdInput || isQueryingRecipient || !securityPassword
                "
              >
                查询
              </n-button>
            </n-space>
            <n-text
              v-if="recipientIdError"
              type="error"
              style="margin-top: 5px; display: block"
            >
              {{ recipientIdError }}
            </n-text>
          </div>

          <!-- 接收者信息展示 -->
          <div class="setting-item" v-if="recipientInfo">
            <label class="setting-label">接收者信息</label>
            <div
              class="recipient-info"
              style="
                background: #f7f8fa;
                padding: 16px;
                border-radius: 8px;
                border: 1px solid #e5e7eb;
                display: flex;
                align-items: flex-start;
                gap: 16px;
                transition: all 0.3s ease;
              "
            >
              <!-- 头像部分 -->
              <div
                class="avatar-container"
                style="
                  position: relative;
                  width: 80px;
                  height: 80px;
                  border-radius: 50%;
                  overflow: hidden;
                  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  transition: all 0.3s ease;
                "
              >
                <img
                  v-if="recipientInfo.avatarUrl && !avatarLoadError"
                  :src="recipientInfo.avatarUrl"
                  alt="角色头像"
                  style="
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    transition: all 0.3s ease;
                  "
                  @error="handleAvatarError"
                  @load="handleAvatarLoad"
                />
                <!-- 头像加载失败或未设置时的 fallback -->
                <div
                  v-else
                  class="avatar-fallback"
                  style="
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 100%;
                    height: 100%;
                    color: white;
                    font-size: 24px;
                    font-weight: bold;
                    text-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
                  "
                >
                  {{ (recipientInfo.name || "未知角色")[0] || "?" }}
                </div>
                <!-- 加载指示器 -->
                <div
                  v-if="isAvatarLoading"
                  class="avatar-loading"
                  style="
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background: rgba(0, 0, 0, 0.5);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 50%;
                  "
                >
                  <div
                    class="loading-spinner"
                    style="
                      width: 30px;
                      height: 30px;
                      border: 3px solid rgba(255, 255, 255, 0.3);
                      border-top: 3px solid white;
                      border-radius: 50%;
                      animation: spin 1s linear infinite;
                    "
                  ></div>
                </div>
              </div>

              <!-- 角色信息部分 -->
              <div class="role-info" style="flex: 1; min-width: 0">
                <div
                  style="
                    margin-bottom: 12px;
                    font-size: 18px;
                    font-weight: bold;
                    color: #1d2129;
                    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
                  "
                >
                  {{ recipientInfo.name || "未知角色" }}
                </div>
                <div
                  class="role-info-grid"
                  style="
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 12px;
                  "
                >
                  <div class="info-item">
                    <div
                      class="info-label"
                      style="
                        font-size: 12px;
                        color: #86909c;
                        margin-bottom: 2px;
                      "
                    >
                      角色ID
                    </div>
                    <div
                      class="info-value"
                      style="font-size: 14px; font-weight: 500; color: #1d2129"
                    >
                      {{ recipientInfo.roleId }}
                    </div>
                  </div>
                  <div class="info-item">
                    <div
                      class="info-label"
                      style="
                        font-size: 12px;
                        color: #86909c;
                        margin-bottom: 2px;
                      "
                    >
                      服务器
                    </div>
                    <div
                      class="info-value"
                      style="font-size: 14px; font-weight: 500; color: #1d2129"
                    >
                      {{ recipientInfo.serverName }}
                    </div>
                  </div>
                  <div class="info-item">
                    <div
                      class="info-label"
                      style="
                        font-size: 12px;
                        color: #86909c;
                        margin-bottom: 2px;
                      "
                    >
                      战力
                    </div>
                    <div
                      class="info-value"
                      style="font-size: 16px; font-weight: 600; color: #667eea"
                    >
                      {{ recipientInfo.power }} {{ recipientInfo.powerUnit }}
                    </div>
                  </div>
                  <div class="info-item">
                    <div
                      class="info-label"
                      style="
                        font-size: 12px;
                        color: #86909c;
                        margin-bottom: 2px;
                      "
                    >
                      军团
                    </div>
                    <div
                      class="info-value"
                      style="font-size: 14px; font-weight: 500; color: #1d2129"
                    >
                      {{ recipientInfo.legionName || "无" }}
                    </div>
                  </div>
                  <div class="info-item" style="grid-column: 1 / -1">
                    <div
                      class="info-label"
                      style="
                        font-size: 12px;
                        color: #86909c;
                        margin-bottom: 2px;
                      "
                    >
                      军团ID
                    </div>
                    <div
                      class="info-value"
                      style="font-size: 14px; font-weight: 500; color: #1d2129"
                    >
                      {{ recipientInfo.legionId || "无" }}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 赠送数量 -->
          <div class="setting-item">
            <label class="setting-label">赠送数量</label>
            <n-input-number
              v-model:value="giftQuantity"
              :min="1"
              :max="1000"
              :step="1"
              placeholder="请输入赠送数量"
            />
          </div>
        </div>

        <!-- 操作按钮 -->
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button
            @click="showLegacyGiftModal = false"
            style="margin-right: 12px"
            >取消</n-button
          >
          <n-button
            type="primary"
            @click="confirmLegacyGift"
            :disabled="!recipientIdInput || !recipientInfo"
          >
            开始赠送
          </n-button>
        </div>
      </div>
    </n-modal>

    <!-- Helper Modal (开箱/钓鱼/招募/按积分开箱) -->
    <n-modal
      v-model:show="showHelperModal"
      preset="card"
      :title="helperModalTitle"
      style="width: 90%; max-width: 400px"
    >
      <div class="settings-content">
        <div class="settings-grid">
          <div class="setting-item" v-if="helperType === 'box'">
            <label class="setting-label">宝箱类型</label>
            <n-select
              v-model:value="helperSettings.boxType"
              :options="boxTypeOptions"
              size="small"
            />
          </div>
          <div class="setting-item" v-if="helperType === 'fish'">
            <label class="setting-label">鱼竿类型</label>
            <n-select
              v-model:value="helperSettings.fishType"
              :options="fishTypeOptions"
              size="small"
            />
          </div>
          <div class="setting-item" v-if="helperType === 'pointsBox'">
            <label class="setting-label">目标积分</label>
            <n-input-number
              v-model:value="helperSettings.targetPoints"
              :min="1"
              :max="1000000"
              :step="100"
              size="small"
              style="width: 100%"
            />
          </div>
          <n-alert
            v-if="helperType === 'pointsBox'"
            type="info"
            style="margin-bottom: 12px"
          >
            按积分开箱不会使用木质宝箱，只使用青铜、黄金和铂金宝箱<br />
            积分: 青铜=10分, 黄金=20分, 铂金=50分
          </n-alert>
          <div class="setting-item" v-if="helperType !== 'pointsBox'">
            <label class="setting-label">消耗数量（10的倍数）</label>
            <n-input-number
              v-model:value="helperSettings.count"
              :min="10"
              :max="10000"
              :step="10"
              size="small"
            />
          </div>
        </div>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button @click="showHelperModal = false" style="margin-right: 12px"
            >取消</n-button
          >
          <n-button type="primary" @click="executeHelper">开始执行</n-button>
        </div>
      </div>
    </n-modal>

    <!-- Smart Box Weekly Task Modal -->
    <n-modal
      v-model:show="showSmartBoxWeeklyModal"
      preset="card"
      title="智能宝箱周任务"
      style="width: 90%; max-width: 420px"
    >
      <div class="settings-content">
        <n-alert type="info" show-icon style="margin-bottom: 16px">
          请选择本次任务允许开启的宝箱类型，至少选择一种。
        </n-alert>
        <div class="settings-grid">
          <div class="setting-item">
            <label class="setting-label">宝箱类型</label>
            <n-checkbox-group v-model:value="smartBoxWeeklySettings.smartBoxTypes">
              <n-space vertical>
                <n-checkbox
                  v-for="option in boxTypeOptions"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </n-checkbox>
              </n-space>
            </n-checkbox-group>
          </div>
          <div class="setting-item">
            <label class="setting-label">任务组数</label>
            <n-input-number
              v-model:value="smartBoxWeeklySettings.smartBoxGroupCount"
              :min="1"
              :max="4"
              :step="1"
              size="small"
              style="width: 100%"
            />
          </div>
        </div>
        <WeeklyRewardSettings v-model="smartBoxWeeklySettings.rewardChoice" />
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button
            @click="showSmartBoxWeeklyModal = false"
            style="margin-right: 12px"
          >
            取消
          </n-button>
          <n-button type="primary" @click="executeSmartBoxWeekly">
            开始执行
          </n-button>
        </div>
      </div>
    </n-modal>

    <n-modal v-model:show="showWeeklyTaskModal" preset="card" :title="weeklyTaskType === 'recruit' ? '智能招募周任务' : '智能黑市周任务'" style="width: 90%; max-width: 560px">
      <n-space vertical>
        <template v-if="weeklyTaskType === 'recruit'">
          <span>任务轮次</span>
          <n-input-number v-model:value="weeklyTaskSettings.roundCount" :min="1" :max="4" :precision="0" />
        </template>
        <JianghuBlackMarketSettings v-else v-model="weeklyTaskSettings.purchases" />
        <WeeklyRewardSettings v-model="weeklyTaskSettings.rewardChoice" />
        <n-button type="primary" @click="executeWeeklyTask">开始执行</n-button>
      </n-space>
    </n-modal>

    <!-- Hero Level Upgrade Modal -->
    <n-modal
      v-model:show="showHeroLevelUpgradeModal"
      preset="card"
      title="批量升级武将"
      style="width: 90%; max-width: 420px"
    >
      <div class="settings-content">
        <n-alert type="info" show-icon style="margin-bottom: 16px">
          将对当前选中的 {{ selectedTokens.length }} 个账号执行升级。所有选中武将共用目标等级，达到目标等级的武将不会操作，升级过程中会自动处理进阶。
        </n-alert>
        <div class="settings-grid">
          <div class="setting-item">
            <label class="setting-label">选择武将（可多选）</label>
            <n-select
              v-model:value="heroLevelUpgradeForm.heroIds"
              :options="heroLevelUpgradeHeroOptions"
              multiple
              filterable
              max-tag-count="responsive"
              placeholder="请选择武将"
            />
            <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px">
              <n-button
                v-for="faction in heroLevelUpgradeFactionOptions"
                :key="faction.value"
                size="small"
                :type="isHeroFactionSelected(faction.value) ? 'primary' : 'default'"
                @click="toggleHeroFaction(faction.value)"
              >
                {{ faction.label }}
              </n-button>
            </div>
          </div>
          <div class="setting-item">
            <label class="setting-label">目标等级</label>
            <n-select
              v-model:value="heroLevelUpgradeForm.targetLevel"
              :options="heroLevelUpgradeLevelOptions"
              placeholder="请选择目标等级"
            />
          </div>
        </div>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button
            @click="showHeroLevelUpgradeModal = false"
            style="margin-right: 12px"
          >
            取消
          </n-button>
          <n-button type="primary" @click="executeHeroLevelUpgrade">
            开始执行
          </n-button>
        </div>
      </div>
    </n-modal>

    <!-- Dream Buy Modal -->
    <n-modal
      v-model:show="showDreamBuyModal"
      preset="card"
      title="梦境商品购买配置"
      style="width: 90%; max-width: 600px"
    >
      <div class="settings-content">
        <div class="settings-grid">
          <n-alert type="info" show-icon style="margin-bottom: 12px">
            请勾选需要购买的商品。只会购买列表中存在的商品。
          </n-alert>

          <div style="display: flex; gap: 12px; margin-bottom: 12px">
            <n-button size="small" type="warning" @click="selectGoldItems">
              一键勾选金币商品
            </n-button>
            <n-button size="small" @click="selectAllItems"> 全选所有 </n-button>
            <n-button size="small" @click="clearAllItems"> 清空选择 </n-button>
          </div>

          <div
            v-for="(merchant, id) in merchantConfig"
            :key="id"
            style="margin-bottom: 16px"
          >
            <div style="font-weight: bold; margin-bottom: 8px">
              {{ merchant.name }}
            </div>
            <n-grid :cols="3" :x-gap="12" :y-gap="8">
              <n-grid-item v-for="(item, index) in merchant.items" :key="index">
                <n-checkbox
                  :value="`${id}-${index}`"
                  :checked="dreamBuyList.includes(`${id}-${index}`)"
                  @update:checked="
                    (checked) => toggleDreamItem(`${id}-${index}`, checked)
                  "
                >
                  {{ item }}
                </n-checkbox>
              </n-grid-item>
            </n-grid>
          </div>
        </div>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button
            @click="showDreamBuyModal = false"
            style="margin-right: 12px"
            >取消</n-button
          >
          <n-button type="primary" @click="saveDreamBuyConfig"
            >保存配置</n-button
          >
        </div>
      </div>
    </n-modal>

    <!-- Black Market Purchase Modal -->
    <n-modal
      v-model:show="showBlackMarketPurchaseModal"
      preset="card"
      title="黑市采购清单配置"
      style="width: 90%; max-width: 760px"
    >
      <div class="settings-content">
        <n-alert type="info" show-icon style="margin-bottom: 12px">
          设置物品和折扣（1至10折）。保存后，点击“同步黑市采购清单”应用到所选账号；原采购次数保持不变。
        </n-alert>

        <div style="display: flex; gap: 12px; margin-bottom: 12px">
          <n-button size="small" type="primary" @click="addBlackMarketPurchaseItem">
            新增条目
          </n-button>
          <n-button size="small" @click="resetBlackMarketPurchaseList">
            恢复默认
          </n-button>
        </div>

        <div
          v-for="(item, index) in blackMarketPurchaseList"
          :key="`${index}-${item.itemId ?? 'new'}`"
          style="
            display: flex;
            flex-wrap: wrap;
            gap: 12px;
            align-items: center;
            margin-bottom: 12px;
          "
        >
          <n-select
            :value="item.itemId"
            :options="blackMarketItemOptions"
            style="width: 160px"
            placeholder="选择常用物品"
            clearable
            filterable
            @update:value="(value) => applyBlackMarketCatalogItem(index, value)"
          />
          <n-input-number
            v-model:value="item.itemId"
            placeholder="物品编号"
            style="width: 130px"
            :min="1"
            :show-button="false"
          />
          <n-input-number
            v-model:value="item.discount"
            placeholder="折扣"
            style="width: 110px"
            :min="1"
            :max="10"
          />
          <n-input style="width: 140px" v-model:value="item.note" placeholder="备注（可选）" />
          <n-button type="error" secondary @click="removeBlackMarketPurchaseItem(index)">
            删除
          </n-button>
        </div>

        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button
            @click="showBlackMarketPurchaseModal = false"
            style="margin-right: 12px"
          >
            取消
          </n-button>
          <n-button type="primary" @click="saveBlackMarketPurchaseConfig">
            保存配置
          </n-button>
        </div>
      </div>
    </n-modal>

    <!-- Tasks List Modal -->
    <n-modal
      v-model:show="showTasksModal"
      preset="card"
      title="定时任务列表"
      style="width: 90%; max-width: 800px"
    >
      <div class="tasks-list" style="max-height: 600px; overflow-y: auto">
        <div
          v-for="task in scheduledTasks"
          :key="task.id"
          class="task-item"
          style="
            margin-bottom: 16px;
            padding: 12px;
            border: 1px solid #e5e7eb;
            border-radius: 8px;
          "
        >
          <div
            style="
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 8px;
            "
          >
            <div style="font-weight: bold">{{ task.name }}</div>
            <n-switch
              v-model:value="task.enabled"
              @update:value="toggleTaskEnabled(task.id, $event)"
            >
            </n-switch>
          </div>
          <div style="margin-bottom: 4px">
            <span style="color: #6b7280">运行类型：</span>
            <span>{{
              task.runType === "daily" ? "每天固定时间" : "Cron表达式"
            }}</span>
          </div>
          <div style="margin-bottom: 4px">
            <span style="color: #6b7280">运行时间：</span>
            <span>{{
              task.runType === "daily" ? task.runTime : task.cronExpression
            }}</span>
          </div>
          <div style="margin-bottom: 4px">
            <span style="color: #6b7280">下次执行：</span>
            <span
              :style="{
                fontWeight: 'bold',
                color: taskCountdowns[task.id]?.isNearExecution
                  ? '#ff4d4f'
                  : '#1677ff',
              }"
            >
              {{
                task.enabled
                  ? taskCountdowns[task.id]?.formatted || "计算中..."
                  : "已禁用"
              }}
            </span>
          </div>
          <div style="margin-bottom: 4px">
            <span style="color: #6b7280">选中账号：</span>
            <span>{{ task.selectedTokens.length }} 个</span>
          </div>
          <div style="margin-bottom: 8px">
            <span style="color: #6b7280">选中任务：</span>
            <span>{{ task.selectedTasks.length }} 个</span>
          </div>
          <div
            v-if="task.legacyExcludedTokens?.length"
            style="margin-bottom: 8px"
          >
            <span style="color: #6b7280">功法跳过：</span>
            <span>{{ task.legacyExcludedTokens.length }} 个</span>
          </div>
          <div style="display: flex; gap: 8px">
            <n-button size="tiny" @click="editTask(task)"> 编辑 </n-button>
            <n-button size="tiny" type="error" @click="deleteTask(task.id)">
              删除
            </n-button>
            <n-button
              size="tiny"
              type="info"
              secondary
              :loading="executingTaskIds.includes(task.id)"
              @click="manualExecuteTask(task)"
            >
              立即执行
            </n-button>
          </div>
        </div>
        <div
          v-if="scheduledTasks.length === 0"
          style="text-align: center; padding: 24px; color: #6b7280"
        >
          暂无定时任务
        </div>
      </div>
    </n-modal>

    <!-- Task Modal -->
    <n-modal
      v-model:show="showTaskModal"
      preset="card"
      :title="editingTask ? '编辑定时任务' : '新增定时任务'"
      style="width: 90%; max-width: 600px"
    >
      <div class="settings-content">
        <div class="settings-grid">
          <div class="setting-item">
            <label class="setting-label">任务名称</label>
            <n-input
              v-model:value="taskForm.name"
              placeholder="请输入任务名称"
            />
          </div>
          <div class="setting-item">
            <label class="setting-label">运行类型</label>
            <n-radio-group
              v-model:value="taskForm.runType"
              @update:value="resetRunType"
            >
              <n-radio value="daily">每天固定时间</n-radio>
              <n-radio value="cron">Cron表达式</n-radio>
            </n-radio-group>
          </div>
          <div class="setting-item" v-if="taskForm.runType === 'daily'">
            <label class="setting-label">运行时间</label>
            <n-time-picker v-model:value="taskForm.runTime" format="HH:mm" />
          </div>
          <div class="setting-item">
            <label class="setting-label">首轮后最多重试</label>
            <n-input-number
              v-model:value="taskForm.retryRounds"
              :min="0"
              :max="20"
              :step="1"
              :precision="0"
            />
            <small>失败账号在首轮之后最多补跑几轮，0 表示不补跑。当前生效 {{ effectiveTaskRetryRounds }} 轮。</small>
          </div>
          <div class="setting-item" v-if="taskForm.runType === 'cron'">
            <label class="setting-label">Cron表达式</label>
            <n-input
              v-model:value="taskForm.cronExpression"
              placeholder="请输入Cron表达式"
              @input="parseCronExpression"
            />

            <!-- Cron表达式解析结果 -->
            <div class="cron-parser" v-if="taskForm.cronExpression">
              <div v-if="cronValidation.valid" class="cron-validation success">
                <n-text type="success">✓ {{ cronValidation.message }}</n-text>
              </div>
              <div v-else class="cron-validation error">
                <n-text type="error">✗ {{ cronValidation.message }}</n-text>
              </div>

              <!-- 未来执行时间 -->
              <div
                v-if="cronValidation.valid && cronNextRuns.length > 0"
                class="cron-next-runs"
              >
                <h4>未来5次执行时间：</h4>
                <ul>
                  <li v-for="(run, index) in cronNextRuns" :key="index">
                    {{ run }}
                  </li>
                </ul>
              </div>
            </div>
          </div>
          <div class="setting-item">
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 8px;
              "
            >
              <label class="setting-label">选择账号</label>
              <n-space size="small">
                <n-button size="small" @click="selectAllTokens">
                  全选
                </n-button>
                <n-button size="small" @click="deselectAllTokens">
                  全不选
                </n-button>
              </n-space>
            </div>

            <!-- 分组快速选择 (仅在定时任务中显示) -->
            <div style="margin-bottom: 12px">
              <div
                style="
                  display: flex;
                  justify-content: space-between;
                  align-items: center;
                  margin-bottom: 8px;
                "
              >
                <div style="font-size: 12px; color: #86909c">
                  快速选择分组：
                </div>
                <n-button
                  type="primary"
                  size="tiny"
                  text
                  @click="showGroupManageModal = true"
                >
                  管理分组
                </n-button>
              </div>
              <div
                v-if="tokenGroups.length === 0"
                style="font-size: 12px; color: #ccc"
              >
                暂无分组
              </div>
              <div style="display: flex; gap: 6px; flex-wrap: wrap">
                <n-button
                  v-for="group in tokenGroups"
                  :key="group.id"
                  size="small"
                  :type="
                    taskScheduleSelectedGroupIds.includes(group.id)
                      ? 'primary'
                      : 'default'
                  "
                  @click="
                    () => {
                      const index = taskScheduleSelectedGroupIds.indexOf(
                        group.id,
                      );
                      const groupTokenIds = getValidGroupTokenIds(group.id);

                      if (index > -1) {
                        // 取消选择该分组
                        taskScheduleSelectedGroupIds.splice(index, 1);
                        taskForm.selectedTokens =
                          taskForm.selectedTokens.filter(
                            (id) => !groupTokenIds.includes(id),
                          );
                      } else {
                        // 选择该分组
                        taskScheduleSelectedGroupIds.push(group.id);
                        groupTokenIds.forEach((id) => {
                          if (!taskForm.selectedTokens.includes(id)) {
                            taskForm.selectedTokens.push(id);
                          }
                        });
                      }
                    }
                  "
                  :style="{
                    borderColor: group.color,
                  }"
                >
                  {{ group.name }}
                </n-button>
              </div>
            </div>

            <n-checkbox-group v-model:value="taskForm.selectedTokens">
              <n-grid :cols="2" :x-gap="12" :y-gap="8">
                <n-grid-item v-for="token in sortedTokens" :key="token.id">
                  <n-checkbox :value="token.id">{{ token.name }}</n-checkbox>
                </n-grid-item>
              </n-grid>
            </n-checkbox-group>
          </div>
          <div class="setting-item">
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 8px;
              "
            >
              <label class="setting-label">选择任务</label>
              <n-space size="small">
                <n-button size="small" @click="selectAllTasks"> 全选 </n-button>
                <n-button size="small" @click="deselectAllTasks">
                  全不选
                </n-button>
              </n-space>
            </div>

            <n-checkbox-group v-model:value="taskForm.selectedTasks">
              <n-tabs
                class="batch-task-tabs"
                type="line"
                animated
                size="small"
                pane-style="padding-top: 12px;"
                default-value="daily"
              >
                <n-tab-pane
                  v-for="group in taskGroupDefinitions"
                  :key="group.name"
                  :name="group.name"
                  :tab="group.label"
                >
                  <n-grid :cols="2" :x-gap="12" :y-gap="8">
                    <n-grid-item
                      v-for="task in groupedAvailableTasks[group.name]"
                      :key="task.value"
                    >
                      <n-checkbox :value="task.value">{{
                        task.label
                      }}</n-checkbox>
                    </n-grid-item>
                  </n-grid>
                </n-tab-pane>

                <n-tab-pane
                  v-if="
                    groupedAvailableTasks['other'] &&
                    groupedAvailableTasks['other'].length > 0
                  "
                  name="other"
                  tab="其他"
                >
                  <n-grid :cols="2" :x-gap="12" :y-gap="8">
                    <n-grid-item
                      v-for="task in groupedAvailableTasks['other']"
                      :key="task.value"
                    >
                      <n-checkbox :value="task.value">{{
                        task.label
                      }}</n-checkbox>
                    </n-grid-item>
                  </n-grid>
                </n-tab-pane>
              </n-tabs>
            </n-checkbox-group>
          </div>
          <SaltBattleSettings v-if="taskForm.selectedTasks.includes('batchSaltBattle')" v-model="taskForm.taskConfig.batchSaltBattle" />
          <div v-if="taskForm.selectedTasks.includes('batchGoldenCheer')" class="setting-item">
            <label class="setting-label">黄金天宫助威目标</label>
            <p>各账号本期一次；跨期后须刷新列表并重新选择目标。</p>
            <n-button @click="refreshGoldenCheerOptions(true)" :loading="goldenCheerLoading" :disabled="isRunning">刷新本期俱乐部</n-button>
            <n-select v-model:value="taskForm.taskConfig.batchGoldenCheer.legionId" :options="goldenCheerOptions" filterable placeholder="选择俱乐部" />
          </div>
          <div
            v-if="
              hasSmartBoxWeeklySelected ||
              hasSmartRecruitWeeklySelected
            "
            class="setting-item"
          >
            <label class="setting-label">任务配置</label>
            <div
              v-if="hasSmartBoxWeeklySelected"
              style="margin-top: 8px"
            >
              <div style="margin-bottom: 6px; color: #4b5563">
                智能宝箱周任务
              </div>
              <n-space align="center">
                <span style="font-size: 12px; color: #86909c">宝箱类型</span>
                <n-select
                  v-model:value="
                    taskForm.taskConfig.batchSmartBoxWeekly.smartBoxTypes
                  "
                  :options="boxTypeOptions"
                  multiple
                  max-tag-count="responsive"
                  size="small"
                  style="width: 220px"
                />
                <span style="font-size: 12px; color: #86909c">任务组数</span>
                <n-input-number
                  v-model:value="
                    taskForm.taskConfig.batchSmartBoxWeekly.smartBoxGroupCount
                  "
                  :min="1"
                  :max="4"
                  :step="1"
                  size="small"
                  style="width: 90px"
                />
              </n-space>
              <WeeklyRewardSettings v-model="taskForm.taskConfig.batchSmartBoxWeekly.rewardChoice" />
            </div>
            <div
              v-if="hasSmartRecruitWeeklySelected"
              style="margin-top: 12px"
            >
              <div style="margin-bottom: 6px; color: #4b5563">
                智能招募周任务
              </div>
              <div style="font-size: 12px; color: #86909c">
                固定规则：活动累计最多四轮；自动读取当前轮进度，只补足到400次，并按配置领取自选大奖。
              </div>
              <n-space align="center" style="margin-top: 8px">
                <span style="font-size: 12px; color: #86909c">任务轮次</span>
                <n-input-number
                  v-model:value="
                    taskForm.taskConfig.batchSmartRecruitWeekly.roundCount
                  "
                  :min="1"
                  :max="4"
                  :step="1"
                  size="small"
                  style="width: 90px"
                />
              </n-space>
              <WeeklyRewardSettings v-model="taskForm.taskConfig.batchSmartRecruitWeekly.rewardChoice" />
            </div>
          </div>
          <div class="setting-item" v-if="hasSmartBlackMarketWeeklySelected">
            <label class="setting-label">江湖黑市周采购清单</label>
            <JianghuBlackMarketSettings v-model="taskForm.taskConfig.batchSmartBlackMarketWeekly.purchases" />
            <WeeklyRewardSettings v-model="taskForm.taskConfig.batchSmartBlackMarketWeekly.rewardChoice" />
          </div>
          <div class="setting-item" v-if="hasLegacyTaskSelected">
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 8px;
              "
            >
              <label class="setting-label">功法跳过账号</label>
              <n-space size="small">
                <n-button size="small" @click="selectAllLegacyExcludedTokens">
                  全选
                </n-button>
                <n-button size="small" @click="clearLegacyExcludedTokens">
                  全不选
                </n-button>
              </n-space>
            </div>
            <n-checkbox-group v-model:value="taskForm.legacyExcludedTokens">
              <n-grid :cols="2" :x-gap="12" :y-gap="8">
                <n-grid-item
                  v-for="token in legacyExcludableTokens"
                  :key="token.id"
                >
                  <n-checkbox :value="token.id">{{ token.name }}</n-checkbox>
                </n-grid-item>
              </n-grid>
            </n-checkbox-group>
            <div
              v-if="legacyExcludableTokens.length === 0"
              style="font-size: 12px; color: #86909c; margin-top: 8px"
            >
              请先选择账号
            </div>
          </div>
        </div>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button @click="showTaskModal = false" style="margin-right: 12px"
            >取消</n-button
          >
          <n-button type="primary" @click="saveTask">保存</n-button>
        </div>
      </div>
    </n-modal>

    <!-- Small-account global settings: same persisted batchSettings as other tasks. -->
    <n-modal v-model:show="showAltSettingsModal" preset="card" title="小号全局配置" style="width: 90%; max-width: 820px">
      <p class="setting-description">对所选账号的手动、批量和定时小号任务生效。武将、鱼灵、宠物等共享配置也会影响使用它们的其他任务。</p>
      <div style="max-height: 65vh; overflow-y: auto; padding: 4px">
        <n-collapse :default-expanded-names="['refine']">
          <n-collapse-item name="club" title="俱乐部与咸臣">
            <div class="settings-grid">
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">小号加入俱乐部号</label>
                <n-input-number
                  v-model:value="batchSettings.legionId"
                  :min="1"
                  :precision="0"
                  clearable
                  placeholder="俱乐部号"
                  size="small"
                  style="width: 140px"
                />
              </div>
              <div class="setting-item">
                <label class="setting-label">咸臣解救执行账号</label>
                <n-select v-model:value="batchSettings.feudatoryRescueTokenId" :options="tokens.map(t => ({ label: t.name || t.id, value: t.id }))" clearable filterable placeholder="不设置则跳过解救" size="small" />
                <span class="setting-description">整批自动寻找咸臣结束后，由此账号征服并释放本轮仍有咸主的账号，再推送报表。每目标最多战败3次，不买精力、不自动腾名额；执行账号无法解救自己。</span>
              </div>
            </div>
          </n-collapse-item>
          <n-collapse-item name="hero" title="武将与装备">
            <div class="settings-grid">
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">水晶所属武将</label>
                <n-select
                  v-model:value="batchSettings.crystalHeroId"
                  :options="heroLevelUpgradeHeroOptions"
                  filterable
                  size="small"
                  style="width: 180px"
                />
              </div>
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">锁定当前水晶属性</label>
                <n-switch v-model:value="batchSettings.crystalLockAttribute" />
              </div>
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">装备升级武将</label>
                <n-select
                  v-model:value="batchSettings.equipmentUpgradeHeroId"
                  :options="heroLevelUpgradeHeroOptions"
                  filterable
                  size="small"
                  style="width: 180px"
                />
              </div>
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">技能觉醒红将</label>
                <n-select
                  v-model:value="batchSettings.awakeningHeroIds"
                  :options="redFragmentPrimaryHeroOptions"
                  multiple
                  clearable
                  filterable
                  size="small"
                  placeholder="请选择红将"
                  style="width: 260px"
                />
              </div>
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">使用万能红碎</label>
                <n-switch v-model:value="batchSettings.useUniversalRed" />
              </div>
              <div
                v-if="batchSettings.useUniversalRed"
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">红将第一优先</label>
                <n-select
                  v-model:value="batchSettings.universalRedPrimaryHeroId"
                  :options="redFragmentPrimaryHeroOptions"
                  filterable
                  size="small"
                  style="width: 180px"
                />
              </div>
              <div
                v-if="batchSettings.useUniversalRed"
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">红将第二优先</label>
                <n-select
                  v-model:value="batchSettings.universalRedSecondaryHeroId"
                  :options="redFragmentSecondaryHeroOptions"
                  filterable
                  size="small"
                  style="width: 180px"
                />
              </div>
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">使用万能橙碎</label>
                <n-switch v-model:value="batchSettings.useUniversalOrange" />
              </div>
              <div
                v-if="batchSettings.useUniversalOrange"
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">橙将优先武将</label>
                <n-select
                  v-model:value="batchSettings.universalOrangeHeroId"
                  :options="orangeFragmentHeroOptions"
                  filterable
                  size="small"
                  style="width: 180px"
                />
              </div>
            </div>
          </n-collapse-item>
          <n-collapse-item name="refine" title="自动洗练">
            <div class="settings-grid">
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">小号洗练武将</label>
                <n-select
                  v-model:value="batchSettings.altRefineHeroId"
                  :options="heroLevelUpgradeHeroOptions"
                  filterable size="small" style="width: 180px"
                />
              </div>
              <div class="setting-item">
                <label class="setting-label">自定义小号洗练目标 <n-switch v-model:value="batchSettings.altRefineCustom" /></label>
                <span class="setting-description">关闭时沿用原规则：橙减伤或红攻击/减伤/技能伤害，四件达标后至少一件有橙/红减伤。仅用白玉，不自动锁孔。</span>
              </div>
              <template v-if="batchSettings.altRefineCustom">
                <div class="setting-item"><label class="setting-label">目标属性（每件至少命中一种）</label><n-select v-model:value="batchSettings.altRefineAttrs" multiple :options="ALT_REFINE_ATTRIBUTES" /></div>
                <div class="setting-item"><label class="setting-label">最低颜色（含更高颜色）</label><n-select v-model:value="batchSettings.altRefineMinColor" :options="ALT_REFINE_COLORS" /></div>
                <div class="setting-item"><label class="setting-label">指定属性装备数量要求 <n-switch v-model:value="batchSettings.altRefineCountEnabled" /></label></div>
                <div v-if="batchSettings.altRefineCountEnabled" class="setting-item">
                  <label class="setting-label">至少几件装备具有指定属性</label>
                  <n-input-number v-model:value="batchSettings.altRefineCount" :min="1" :max="4" :precision="0" />
                  <n-select v-model:value="batchSettings.altRefineCountAttr" :options="ALT_REFINE_ATTRIBUTES.filter(a => batchSettings.altRefineAttrs?.includes(a.value))" placeholder="选择目标属性之一" />
                  <span class="setting-description">按四件装备统计，每件只计一次；指定属性也需达到最低颜色。先让四件达标，再补足指定属性装备数；整件重洗可能覆盖原属性，不使用彩玉锁孔。</span>
                </div>
              </template>
              <div class="setting-item">
                <label class="setting-label">单次白玉使用次数上限（每个账号）</label>
                <n-input-number
                  v-model:value="batchSettings.altRefineLimit"
                  :min="1" :precision="0" size="small"
                />
                <span class="setting-description">默认1000次，为每个账号本次四件装备的累计洗练次数。按武器、铠甲、头冠、坐骑顺序执行，已有目标属性直接跳过；未达标装备的锁定孔位需先手动解锁。</span>
              </div>
            </div>
          </n-collapse-item>
          <n-collapse-item name="fish-pet" title="鱼灵与宠物">
            <div class="settings-grid">
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">珍珠采购后自动升星</label>
                <n-switch v-model:value="batchSettings.pearlFishAutoUpgrade" />
              </div>
              <div class="setting-item">
                <span class="setting-description">优先补齐当前最高星赤羽升4星所缺数量（60珍珠/条），再用剩余珍珠买八卦（75珍珠/条）。仅对本次实际采购成功的鱼灵升星并佩戴：吕布戴最高星赤羽，诸葛亮戴最高星八卦。赤羽最多升4星，八卦最多升5星；没有采购则不操作。</span>
              </div>
              <div
                class="setting-item"
                style="flex-direction: row; justify-content: space-between; align-items: center"
              >
                <label class="setting-label">鱼灵替换武将</label>
                <n-select
                  v-model:value="batchSettings.fishReplacementHeroId"
                  :options="heroLevelUpgradeHeroOptions"
                  filterable
                  size="small"
                  style="width: 180px"
                />
              </div>
              <div class="setting-item">
                <label class="setting-label">宠物自动合成最高品质</label>
                <n-select v-model:value="batchSettings.petMergeMaxColor" :options="[{label:'白',value:1},{label:'绿',value:2},{label:'蓝',value:3},{label:'紫（默认）',value:4},{label:'橙',value:5},{label:'红',value:6}]" size="small" />
                <span class="setting-description">先使用白、绿、蓝宠物蛋，槽位满时合成腾位并继续开蛋；不购买槽位。默认合成白、绿、蓝、紫；跳过当前佩戴、锁定及金色宠物。紫色及以上继承较高等级宠物，同等级优先靠前槽位。执行前弹窗确认。</span>
              </div>
            </div>
          </n-collapse-item>
          <n-collapse-item name="black-market" title="黑市按折扣直购设置">
            <n-alert
              type="success"
              :show-icon="false"
              style="margin: 8px 0"
            >
              这些设置只供“黑市按折扣直购”使用。每轮购买后按次数刷新，并继续购买刷新后的符合商品；默认刷新1次。该任务不读取或修改游戏内采购清单，也不影响原有“一键黑市采购”。
            </n-alert>
            <div class="settings-grid" style="margin-bottom: 8px">
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">自动刷新次数</label>
                <n-input-number
                  v-model:value="batchSettings.blackMarketRefreshCount"
                  :min="0"
                  :max="10"
                  :step="1"
                  size="small"
                  style="width: 120px"
                />
              </div>
            </div>
            <div class="black-market-discount-grid">
              <div
                v-for="item in BLACK_MARKET_ITEMS"
                :key="item.itemId"
                class="black-market-discount-item"
              >
                <span class="black-market-discount-name">{{ item.name }}</span>
                <n-input-number
                  v-model:value="batchSettings.blackMarketDiscounts[item.itemId]"
                  :min="1"
                  :max="10"
                  :step="1"
                  size="small"
                  class="black-market-discount-input"
                >
                  <template #suffix>折</template>
                </n-input-number>
              </div>
            </div>
            <div style="margin-top: 8px; text-align: right">
              <n-button size="tiny" @click="resetBlackMarketDiscounts">
                恢复预设阈值
              </n-button>
            </div>
          </n-collapse-item>
        </n-collapse>
      </div>
      <div class="modal-actions" style="margin-top: 20px; text-align: right">
        <n-button @click="showAltSettingsModal = false" style="margin-right: 12px">取消</n-button>
        <n-button type="primary" @click="saveBatchSettings">保存配置</n-button>
      </div>
    </n-modal>

    <!-- Batch Settings Modal -->
    <n-modal
      v-model:show="showBatchSettingsModal"
      preset="card"
      title="全局任务设置"
      style="width: 90%; max-width: 820px"
    >
      <n-button :disabled="isRunning" @click="showCheerShopModal = true">配置月度助威商店采购</n-button>
        <div class="settings-content">
        <n-grid :cols="2" :x-gap="24">
          <!-- 左列：批量操作设置 -->
          <n-grid-item>
            <n-divider title-placement="left" style="margin: 1px 0 8px 0"
              >批量操作设置</n-divider
            >
            <div class="settings-grid">
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">开箱数量(10倍)</label>
                <n-input-number
                  v-model:value="batchSettings.boxCount"
                  :min="10"
                  :max="10000"
                  :step="10"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">钓鱼数量(10倍)</label>
                <n-input-number
                  v-model:value="batchSettings.fishCount"
                  :min="10"
                  :max="10000"
                  :step="10"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">招募数量(10倍)</label>
                <n-input-number
                  v-model:value="batchSettings.recruitCount"
                  :min="10"
                  :max="10000"
                  :step="10"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">默认宝箱类型</label>
                <n-select
                  v-model:value="batchSettings.defaultBoxType"
                  :options="boxTypeOptions"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">默认鱼竿类型</label>
                <n-select
                  v-model:value="batchSettings.defaultFishType"
                  :options="fishTypeOptions"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">按积分开箱目标</label>
                <n-input-number
                  v-model:value="batchSettings.targetBoxPoints"
                  :min="1"
                  :max="1000000"
                  :step="100"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">梦境商品购买配置</label>
                <n-button size="small" @click="openDreamBuyModal"
                  >点击配置</n-button
                >
              </div>
            </div>
            <n-divider title-placement="left" style="margin: 12px 0 8px 0"
              >自动兑换码设置</n-divider
            >
            <n-alert type="info" :show-icon="false" style="margin: 8px 0">
              可执行内置默认清单，或输入多个自定义兑换码。单个兑换失败会写入日志，并继续执行后续兑换码。
            </n-alert>
            <div class="setting-item">
              <n-radio-group v-model:value="batchSettings.redemptionCodeMode">
                <n-space>
                  <n-radio value="default">默认清单</n-radio>
                  <n-radio value="custom">自定义清单</n-radio>
                </n-space>
              </n-radio-group>
            </div>
            <n-input
              v-if="batchSettings.redemptionCodeMode === 'custom'"
              v-model:value="batchSettings.customRedemptionCodes"
              type="textarea"
              placeholder="每行输入一个兑换码，也支持逗号或空格分隔"
              :autosize="{ minRows: 5, maxRows: 10 }"
            />
            <n-input
              v-else
              :value="DEFAULT_REDEMPTION_CODES.join('\n')"
              type="textarea"
              readonly
              :autosize="{ minRows: 5, maxRows: 10 }"
            />
            <n-divider title-placement="left">周常自选大奖</n-divider>
            <div v-for="week in [{ key: 'box', name: '智能宝箱周' }, { key: 'recruit', name: '智能招募周' }, { key: 'blackMarket', name: '智能黑市周' }]" :key="week.key" class="setting-item">
              <label class="setting-label">{{ week.name }}</label>
              <WeeklyRewardSettings v-model="batchSettings.weeklyRewardChoices[week.key]" />
            </div>
            <n-divider title-placement="left">江湖黑市周采购设置</n-divider>
            <JianghuBlackMarketSettings v-model="batchSettings.jianghuBlackMarketPurchases" />
            <n-divider title-placement="left" style="margin: 12px 0 8px 0"
              >功法赠送设置</n-divider
            >
            <div class="settings-grid">
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">接收者ID</label>
                <n-input-number
                  v-model:value="batchSettings.receiverId"
                  placeholder="ID"
                  size="small"
                  style="width: 100px"
                  :show-button="false"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">密码</label>
                <n-input
                  v-model:value="batchSettings.password"
                  type="password"
                  placeholder="密码"
                  size="small"
                  style="width: 100px"
                />
              </div>
            </div>
          </n-grid-item>
          <!-- 右列：延迟与连接设置 -->
          <n-grid-item>
            <n-divider title-placement="left" style="margin: 1px 0 8px 0"
              >延迟设置(ms)</n-divider
            >
            <div class="settings-grid">
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">命令延迟</label>
                <n-input-number
                  v-model:value="batchSettings.commandDelay"
                  :min="100"
                  :max="2000"
                  :step="100"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">任务间延迟</label>
                <n-input-number
                  v-model:value="batchSettings.taskDelay"
                  :min="100"
                  :max="2000"
                  :step="100"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">操作延迟</label>
                <n-input-number
                  v-model:value="batchSettings.actionDelay"
                  :min="100"
                  :max="2000"
                  :step="100"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">首轮后最多重试</label>
                <n-input-number
                  v-model:value="batchSettings.retryRounds"
                  :min="0"
                  :max="20"
                  :step="1"
                  :precision="0"
                  size="small"
                  style="width: 100px"
                />
                <small>日常任务失败账号在首轮之后最多补跑几轮，0 表示不补跑</small>
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">战斗延迟</label>
                <n-input-number
                  v-model:value="batchSettings.battleDelay"
                  :min="100"
                  :max="2000"
                  :step="100"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">刷新延迟</label>
                <n-input-number
                  v-model:value="batchSettings.refreshDelay"
                  :min="500"
                  :max="3000"
                  :step="100"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">长延迟</label>
                <n-input-number
                  v-model:value="batchSettings.longDelay"
                  :min="1000"
                  :max="10000"
                  :step="500"
                  size="small"
                  style="width: 100px"
                />
              </div>
            </div>
            <n-divider title-placement="left" style="margin: 12px 0 8px 0">怪异塔设置</n-divider>
            <div class="settings-grid">
              <div class="setting-item">
                <label class="setting-label">怪异塔爬塔次数</label>
                <n-input-number
                  v-model:value="batchSettings.weirdTowerClimbCount"
                  :min="1"
                  :max="1000"
                  :precision="0"
                  :step="1"
                  size="small"
                />
                <span style="font-size: 12px; color: #86909c">
                  每个账号每次任务的最多挑战次数，所有账号共用；体力不足或连续失败时提前停止。
                </span>
              </div>
            </div>
            <n-divider title-placement="left" style="margin: 12px 0 8px 0"
              >连接设置</n-divider
            >
            <div class="settings-grid">
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">最大并发数</label>
                <n-input-number
                  v-model:value="batchSettings.maxActive"
                  :min="1"
                  :max="20"
                  :step="1"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">连接超时(ms)</label>
                <n-input-number
                  v-model:value="batchSettings.connectionTimeout"
                  :min="1000"
                  :max="30000"
                  :step="1000"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">重连等待(ms)</label>
                <n-input-number
                  v-model:value="batchSettings.reconnectDelay"
                  :min="100"
                  :max="5000"
                  :step="100"
                  size="small"
                  style="width: 100px"
                />
              </div>
            </div>
            <n-divider title-placement="left" style="margin: 12px 0 8px 0"
              >系统设置</n-divider
            >
            <div class="settings-grid">

              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">最大日志条目</label>
                <n-input-number
                  v-model:value="batchSettings.maxLogEntries"
                  :min="100"
                  :max="5000"
                  :step="100"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <div class="setting-label-block">
                  <label class="setting-label">漏执行自动补做</label>
                  <span class="setting-description">
                    关闭后不会检查漏执行任务，也不会发送漏执行通知或自动补做。
                  </span>
                </div>
                <n-switch v-model:value="batchSettings.enableMissedTaskReExecution" />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
              >
                <label class="setting-label">定时刷新页面</label>
                <n-switch v-model:value="batchSettings.enableRefresh" />
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
                v-if="batchSettings.enableRefresh"
              >
                <label class="setting-label">刷新方式</label>
                <n-radio-group v-model:value="batchSettings.refreshType" size="small">
                  <n-radio value="interval">固定间隔</n-radio>
                  <n-radio value="cron">Cron 表达式</n-radio>
                </n-radio-group>
              </div>
              <div
                class="setting-item"
                style="
                  flex-direction: row;
                  justify-content: space-between;
                  align-items: center;
                "
                v-if="batchSettings.enableRefresh && batchSettings.refreshType === 'interval'"
              >
                <label class="setting-label">刷新间隔(分钟)</label>
                <n-input-number
                  v-model:value="batchSettings.refreshInterval"
                  :min="10"
                  :max="1440"
                  :step="30"
                  size="small"
                  style="width: 100px"
                />
              </div>
              <div
                class="setting-item"
                v-if="batchSettings.enableRefresh && batchSettings.refreshType === 'cron'"
              >
                <label class="setting-label">Cron 表达式</label>
                <n-input
                  v-model:value="batchSettings.refreshCronExpression"
                  placeholder="例如 0 */6 * * * 表示每6小时整点刷新"
                  size="small"
                />
                <div class="cron-parser" v-if="batchSettings.refreshCronExpression">
                  <div v-if="refreshCronValidation.valid" class="cron-validation success">
                    <n-text type="success">✓ {{ refreshCronValidation.message }}</n-text>
                  </div>
                  <div v-else class="cron-validation error">
                    <n-text type="error">✗ {{ refreshCronValidation.message }}</n-text>
                  </div>
                  <div
                    v-if="refreshCronValidation.valid && refreshCronNextRuns.length > 0"
                    class="cron-next-runs"
                  >
                    <h4>未来5次刷新时间：</h4>
                    <ul>
                      <li v-for="(run, index) in refreshCronNextRuns" :key="index">
                        {{ run }}
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
            <n-divider title-placement="left" style="margin: 12px 0 8px 0">WxPusher 推送通知</n-divider>
            <div class="settings-grid">
              <div class="setting-item" style="flex-direction: row; justify-content: space-between; align-items: center;">
                <label class="setting-label">启用 WxPusher 推送</label>
                <n-switch v-model:value="batchSettings.wxpusherEnabled" />
              </div>
              <div v-if="batchSettings.wxpusherEnabled">
                <div class="setting-item" style="flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <label class="setting-label">AppToken</label>
                  <n-input v-model:value="batchSettings.wxpusherAppToken" placeholder="AT_xxx" size="small" style="width: 200px" />
                </div>
                <div class="setting-item" style="flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <label class="setting-label">UID (逗号分隔)</label>
                  <n-input v-model:value="batchSettings.wxpusherUids" placeholder="UID_xxx" size="small" style="width: 200px" />
                </div>
                <div class="setting-item" style="flex-direction: row; justify-content: flex-end; align-items: center;">
                  <n-button size="small" @click="testWxPusher">发送测试消息</n-button>
                </div>
              </div>
            </div>
            <n-divider title-placement="left" style="margin: 12px 0 8px 0">PushPlus 推送通知</n-divider>
            <div class="settings-grid">
              <div class="setting-item" style="flex-direction: row; justify-content: space-between; align-items: center;">
                <label class="setting-label">启用 PushPlus 推送</label>
                <n-switch v-model:value="batchSettings.pushplusEnabled" />
              </div>
              <div v-if="batchSettings.pushplusEnabled">
                <div class="setting-item" style="flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <label class="setting-label">Token</label>
                  <n-input v-model:value="batchSettings.pushplusToken" placeholder="pushplus token" size="small" style="width: 200px" />
                </div>
                <div class="setting-item" style="flex-direction: row; justify-content: flex-end; align-items: center;">
                  <n-button size="small" @click="testPushPlus">发送测试消息</n-button>
                </div>
              </div>
            </div>
          </n-grid-item>
        </n-grid>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button
            @click="showBatchSettingsModal = false"
            style="margin-right: 12px"
            >取消</n-button
          >
          <n-button type="primary" @click="saveBatchSettings"
            >保存设置</n-button
          >
        </div>
      </div>
    </n-modal>

    <n-modal v-model:show="showCheerShopModal" preset="card" title="助威商店采购清单" style="width: 620px; max-width: 95%">
      <p>使用助威币；数量为本期累计采购目标，已购买部分会扣除，0 表示不购买。按下列顺序采购，余额不足时购买可负担数量。商店按游戏周期重置。</p>
      <n-space vertical>
        <div v-for="good in CHEER_SHOP_GOODS" :key="good.id" style="display: flex; justify-content: space-between; gap: 12px">
          <span>{{ good.name }}（{{ good.price }} 助威币 / 份）</span>
          <n-input-number v-model:value="batchSettings.cheerShopPurchases[good.id]" :min="0" :max="good.limit" :precision="0" :disabled="isRunning" style="width: 130px" />
        </div>
        <n-button type="primary" :disabled="isRunning" @click="saveBatchSettings(); showCheerShopModal = false">保存采购清单</n-button>
      </n-space>
    </n-modal>
    <n-modal v-model:show="showGoldenCheerModal" preset="card" title="黄金天宫助威" style="width: 600px; max-width: 90%">
      <p>每个选中账号本期助威一次；已助威账号自动跳过。请先刷新本期俱乐部列表。</p>
      <n-space vertical>
        <n-button @click="refreshGoldenCheerOptions(false)" :loading="goldenCheerLoading" :disabled="isRunning">刷新本期俱乐部</n-button>
        <n-select v-model:value="batchSettings.goldenCheerLegionId" :options="goldenCheerOptions" filterable placeholder="选择要助威的俱乐部" />
        <n-button type="primary" @click="handleGoldenCheer" :disabled="isRunning || !batchSettings.goldenCheerLegionId || !batchSettings.goldenCheerPhase">开始批量助威</n-button>
      </n-space>
    </n-modal>

    <!-- War Guess Modal -->
    <n-modal
      v-model:show="showWarGuessModal"
      preset="card"
      title="月赛助威"
      style="width: 90%; max-width: 800px"
    >
      <div class="settings-content">
        <div class="settings-grid" style="display: block">
          <div
            style="
              margin-bottom: 16px;
              display: flex;
              align-items: center;
              gap: 12px;
            "
          >
            <span style="font-size: 16px">拍手器:</span>
            <n-input-number
              v-model:value="warGuessCoin"
              placeholder="拍手器"
              :min="1"
              :max="20"
              style="width: 120px"
            >
            </n-input-number>
            <n-button
              type="primary"
              @click="handleWarGuessCheer"
              :disabled="!selectedWarGuessLegionId || isRunning"
            >
              助威
            </n-button>
            <n-button @click="fetchWarGuessRank" :loading="warGuessLoading">
              刷新数据
            </n-button>
          </div>

          <n-data-table
            :columns="warGuessColumns"
            :data="warGuessList"
            :loading="warGuessLoading"
            :row-key="(row) => row.id"
            :checked-row-keys="
              selectedWarGuessLegionId ? [selectedWarGuessLegionId] : []
            "
            @update:checked-row-keys="
              (keys) => (selectedWarGuessLegionId = keys[0])
            "
            :row-props="warGuessRowProps"
            style="height: 400px; flex: 1"
            flex-height
          />
        </div>
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button @click="showWarGuessModal = false">关闭</n-button>
        </div>
      </div>
    </n-modal>

    <!-- Token Group Management Modal -->
    <n-modal
      v-model:show="showGroupManageModal"
      preset="card"
      title="分组管理"
      style="width: 90%; max-width: 800px"
    >
      <div class="settings-content">
        <!-- 创建新分组 -->
        <n-divider title-placement="left" style="margin: 0 0 16px 0">
          创建新分组
        </n-divider>
        <div style="margin-bottom: 24px">
          <div
            style="
              display: flex;
              gap: 12px;
              align-items: center;
              margin-bottom: 12px;
              flex-wrap: wrap;
            "
          >
            <n-input
              v-model:value="newGroupName"
              placeholder="输入分组名称"
              style="width: 200px"
              size="small"
            />
            <div style="display: flex; gap: 8px; align-items: center">
              <span style="font-size: 12px">选择颜色:</span>
              <div style="display: flex; gap: 6px">
                <div
                  v-for="color in groupColors"
                  :key="color"
                  :style="{
                    width: '24px',
                    height: '24px',
                    backgroundColor: color,
                    borderRadius: '4px',
                    border:
                      newGroupColor === color
                        ? '3px solid #000'
                        : '2px solid #ddd',
                    cursor: 'pointer',
                    transition: 'transform 0.2s',
                  }"
                  @click="newGroupColor = color"
                  @mouseover="$event.target.style.transform = 'scale(1.1)'"
                  @mouseleave="$event.target.style.transform = 'scale(1)'"
                />
              </div>
            </div>
            <n-button type="primary" size="small" @click="createNewGroup">
              创建分组
            </n-button>
          </div>

          <!-- 选择包含的账号 -->
          <div
            style="
              background: #f9f9f9;
              padding: 12px;
              border-radius: 8px;
              border: 1px solid #eee;
            "
          >
            <div
              style="
                display: flex;
                justify-content: space-between;
                margin-bottom: 8px;
              "
            >
              <span style="font-size: 13px; font-weight: bold"
                >包含账号 ({{ newGroupSelectedTokens.length }})</span
              >
              <n-space size="small">
                <n-button size="tiny" @click="selectAllNewGroup">全选</n-button>
                <n-button size="tiny" @click="deselectAllNewGroup"
                  >全不选</n-button
                >
              </n-space>
            </div>
            <div style="max-height: 150px; overflow-y: auto">
              <n-checkbox-group v-model:value="newGroupSelectedTokens">
                <n-grid :cols="3" :x-gap="12" :y-gap="8">
                  <n-grid-item v-for="token in sortedTokens" :key="token.id">
                    <n-checkbox :value="token.id">{{ token.name }}</n-checkbox>
                  </n-grid-item>
                </n-grid>
              </n-checkbox-group>
            </div>
          </div>
        </div>

        <!-- 分组列表 -->
        <n-divider title-placement="left" style="margin: 0 0 16px 0">
          分组列表
        </n-divider>
        <div
          style="
            max-height: 500px;
            overflow-y: auto;
            border: 1px solid #e5e7eb;
            border-radius: 8px;
            padding: 12px;
          "
        >
          <div
            v-for="group in tokenGroups"
            :key="group.id"
            style="
              padding: 12px;
              border: 1px solid #e5e7eb;
              border-radius: 6px;
              margin-bottom: 12px;
              background: #fafafa;
            "
          >
            <div
              style="
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 12px;
              "
            >
              <div style="flex: 1">
                <!-- 编辑模式 -->
                <div
                  v-if="editingGroupId === group.id"
                  style="display: flex; gap: 8px"
                >
                  <n-input
                    v-model:value="editingGroupName"
                    placeholder="分组名称"
                    size="small"
                    style="width: 150px"
                  />
                  <div style="display: flex; gap: 6px; align-items: center">
                    <div
                      v-for="color in groupColors"
                      :key="color"
                      :style="{
                        width: '20px',
                        height: '20px',
                        backgroundColor: color,
                        borderRadius: '4px',
                        border:
                          editingGroupColor === color
                            ? '3px solid #000'
                            : '2px solid #ddd',
                        cursor: 'pointer',
                      }"
                      @click="editingGroupColor = color"
                    />
                  </div>
                  <n-button
                    size="small"
                    type="primary"
                    @click="saveEditGroup"
                    style="width: 60px"
                  >
                    保存
                  </n-button>
                  <n-button
                    size="small"
                    @click="cancelEditGroup"
                    style="width: 60px"
                  >
                    取消
                  </n-button>
                </div>
                <!-- 显示模式 -->
                <div v-else>
                  <div
                    style="
                      display: flex;
                      align-items: center;
                      gap: 8px;
                      margin-bottom: 8px;
                    "
                  >
                    <div
                      :style="{
                        width: '16px',
                        height: '16px',
                        backgroundColor: group.color,
                        borderRadius: '3px',
                      }"
                    />
                    <span style="font-weight: 500; font-size: 14px">
                      {{ group.name }}
                    </span>
                    <n-tag size="small" type="info">
                      {{ getValidGroupTokenIds(group.id).length }} 个账号
                    </n-tag>
                  </div>
                  <div
                    style="
                      display: flex;
                      gap: 4px;
                      flex-wrap: wrap;
                      margin-bottom: 8px;
                    "
                  >
                    <div
                      v-for="tokenId in getValidGroupTokenIds(group.id)"
                      :key="tokenId"
                      style="
                        padding: 2px 8px;
                        background: white;
                        border: 1px solid #ddd;
                        border-radius: 4px;
                        font-size: 12px;
                        display: flex;
                        align-items: center;
                        gap: 4px;
                      "
                    >
                      {{ tokens.find((t) => t.id === tokenId)?.name }}
                      <n-button
                        size="tiny"
                        type="error"
                        text
                        @click="removeTokenFromSelectedGroup(group.id, tokenId)"
                      >
                        ×
                      </n-button>
                    </div>
                  </div>
                  <!-- 添加token到分组 -->
                  <div style="margin-bottom: 8px">
                    <n-select
                      placeholder="添加账号到分组"
                      size="small"
                      filterable
                      :options="
                        tokens
                          .filter(
                            (t) =>
                              !getValidGroupTokenIds(group.id).includes(t.id),
                          )
                          .map((t) => ({ label: t.name, value: t.id }))
                      "
                      @update:value="
                        (tokenId) => {
                          if (tokenId) {
                            addTokenToSelectedGroup(group.id, tokenId);
                          }
                        }
                      "
                    />
                  </div>
                </div>
              </div>

              <!-- 操作按钮 -->
              <div
                style="display: flex; gap: 8px"
                v-if="editingGroupId !== group.id"
              >
                <n-button size="small" @click="startEditGroup(group.id)">
                  编辑
                </n-button>
                <n-button
                  size="small"
                  type="error"
                  @click="deleteGroup(group.id)"
                >
                  删除
                </n-button>
              </div>
            </div>
          </div>

          <div
            v-if="tokenGroups.length === 0"
            style="text-align: center; padding: 24px; color: #86909c"
          >
            暂无分组，请创建一个新分组
          </div>
        </div>

        <!-- 关闭按钮 -->
        <div class="modal-actions" style="margin-top: 20px; text-align: right">
          <n-button @click="showGroupManageModal = false">关闭</n-button>
        </div>
      </div>
    </n-modal>
  </div>
  <n-modal v-model:show="saltBattlePreviewOpen" preset="card" title="自动盐场预览" style="width: min(860px, 95vw)">
    <n-space vertical>
      <SaltBattleSettings v-model="batchSettings.saltBattle" />
      <div v-for="row in saltBattlePreviews" :key="row.tokenId">
        {{ row.name }}：{{ row.reason || `战场${row.battlefieldId}，${row.playerState}，目标${row.targetId}，路径${row.distance ?? '—'}格，加速单价${row.speedCost}金砖` }}
      </div>
      <n-text depth="3">执行时逐账号重新核对资格和最近地块，实际目标可能变化。预览未布阵、加速或攻击。</n-text>
      <n-space justify="end">
        <n-button @click="saltBattlePreviewOpen = false">关闭</n-button>
        <n-button type="primary" :disabled="isRunning || !saltBattlePreviews.some(row => !row.reason)" @click="saltBattlePreviewOpen = false; batchSaltBattle()">全程加速、攻击一次并回营</n-button>
      </n-space>
    </n-space>
  </n-modal>
</template>

<script setup>
import { getClubOptions, getClubTokenIds } from "@/utils/tokenClubInfo.js";
import { APEX_SHOP_OPTIONS } from '@/utils/apexShop.js';
import { ALT_REFINE_ATTRIBUTES, ALT_REFINE_COLORS } from "@/utils/altRefinePolicy.js";
import { createTasksAltUtilities } from "@/utils/batch/tasksAltUtilities.js";
import SaltBattleSettings from "@/components/SaltBattleSettings.vue";
import { createTasksSaltBattle } from "@/utils/batch/tasksSaltBattle.js";
import { DEFAULT_SALT_BATTLE_SETTINGS } from "@/utils/saltWarRunner.js";
import { connectWithTokenRefresh } from "@/utils/batch/connectWithTokenRefresh.js";
import RechargeExchangeDialog from "@/components/RechargeExchangeDialog.vue";
import { createTasksRecharge } from "@/utils/batch/tasksRecharge.js";
import { loadBlessingShopCatalog, exchangeBlessingItems } from "@/utils/blessingShop.js";
import { loadPhotoExchangeCatalog, exchangePhotoItems, runPhotoStandard, runPhotoWhiteJade } from "@/utils/photoActivity.js";
import { DEFAULT_WEIRD_TOWER_CLIMB_COUNT, normalizeWeirdTowerClimbCount } from "@/utils/evoTowerRewards.js";
import {
  blackMarketItemCatalog, createBlackMarketPurchaseEntry,
  defaultBlackMarketPurchaseList, normalizeBlackMarketPurchaseList,
} from "@/utils/batch/blackMarketConfig.js";
import WeeklyRewardSettings from "@/components/Common/WeeklyRewardSettings.vue";
import { normalizeWeeklyRewardChoice } from "@/utils/weeklyReward.js";
import JianghuBlackMarketSettings from "@/components/Common/JianghuBlackMarketSettings.vue";
import { DEFAULT_JIANGHU_BLACK_MARKET_PURCHASES, normalizeJianghuBlackMarketPurchases } from "@/utils/jianghuBlackMarketWeekly.js";
import { runLegacyFullGift } from '@/utils/legacyFullGift.js';
import { runCampfireLottery } from '@/utils/campfireLottery.js';
import { groupTaskCatalog } from '@/utils/batch/taskCatalog.js';
import { CHEER_SHOP_GOODS } from '@/utils/cheerShop.js';
// Import required dependencies
import {
  ref,
  computed,
  nextTick,
  reactive,
  watch,
  onMounted,
  onBeforeUnmount,
  h,
} from "vue";
import { useTokenStore, gameTokens, tokenGroups } from "@/stores/tokenStore";
import { $emit } from "@/stores/events/index.ts";
import { getTaskErrorStatus, getBatchRetryTokenIds, getDailyRunStatus, normalizeTaskResultStatus, summarizeScheduledAccount, getScheduledTaskRetryRounds, normalizeScheduledTaskRetryRounds, DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS, retryStateKey, readRetryState, writeRetryState, getUsedRounds, getFailedAccounts, recordAccountAttempt } from "@/utils/scheduledTaskResult.js";
import { DailyTaskRunner } from "@/utils/dailyTaskRunner";
import {
  buildSnapshotWithIndexedDB,
  applySnapshotWithIndexedDB,
  sanitizeScheduledTaskForSnapshot,
} from "@/utils/backup/snapshotBuilder";
import { preloadQuestions } from "@/utils/studyQuestionsFromJSON.js";
import { useDialog, useMessage } from "naive-ui";
import { Settings } from "@vicons/ionicons5";

// Import batch task modules
import {
  // Constants
  boxTypeOptions,
  fishTypeOptions,
  formationOptions,
  bossTimesOptions,
  availableTasks,
  FISH_TARGET,
  ARENA_TARGET,
  taskColumns,
  defaultSettings,
  defaultBatchSettings,
  defaultTemplate,
  defaultTaskForm,
  defaultHelperSettings,
  DEFAULT_REDEMPTION_CODES,
  normalizeRedemptionCodeSettings,
  // Cron utilities
  validateCronField,
  validateCronExpression,
  parseCronField,
  calculateNextRuns,
  calculateNextExecutionTime,
  calculateLastExpectedExecutionTime,
  formatTimeDifference,
  matchesCronExpression,
  evaluateRefresh,
  // Connection manager
  createConnectionManager,
  getActivityStatus,
  getTodayStartSec,
  isTodayAvailable,
  calculateMonthProgress,
  pickArenaTargetId,
  // Log utilities
  createLogManager,
  addTaskSaveLog,
  // Task factories
  createTasksHangUp,
  createTasksBottle,
  createTasksTower,
  createTasksItem,
  createTasksRefine,
  createTasksCollectionRewards,
  createConfirmedPearlFishTasks,
  createConfirmedPetMergeTask,
  createTasksDungeon,
  createTasksArena,
  createTasksStore,
  createTasksLegacy,
  createTasksSalt,
  createTasksCamp,
  createTasksMainLevel,
  createTasksFeudatory,
  createTasksFootball,
  createTasksApex,
  createTasksMatchRoom,
  createTasksXuanwuBlessing,
} from "@/utils/batch";
import { createTasksSignupCheer } from "@/utils/batch/tasksSignupCheer.js";

import { merchantConfig, goldItemsConfig } from "@/utils/dreamConstants";
import {
  BLACK_MARKET_ITEMS,
  DEFAULT_BLACK_MARKET_DISCOUNTS,
  DEFAULT_BLACK_MARKET_REFRESH_COUNT,
  normalizeBlackMarketSettings,
} from "@/utils/blackMarket.js";
import { HERO_DICT } from "@/utils/HeroList";
import { sendWxPusherMessage, sendPushPlusMessage, formatScheduledTaskNotification, formatBatchTaskNotification, formatMissedExecutionNotification } from "@/utils/wxpusher";

// Initialize token store, message service, and task runner
const tokenStore = useTokenStore();
const message = useMessage();
const dialog = useDialog();

// 排序配置（从localStorage读取，与TokenImport共享）
const savedSortConfig = localStorage.getItem("tokenSortConfig");
const sortConfig = ref(
  savedSortConfig
    ? JSON.parse(savedSortConfig)
    : {
        field: "createdAt", // 排序字段：name, server, createdAt, lastUsed
        direction: "asc", // 排序方向：asc, desc
      },
);

const TOKEN_ORDER_STORAGE_KEY = "batchTokenOrder";

const loadBatchTokenOrder = () => {
  try {
    const raw = localStorage.getItem(TOKEN_ORDER_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("Failed to load token order:", error);
    return [];
  }
};

const batchTokenOrder = ref(loadBatchTokenOrder());

const saveBatchTokenOrder = () => {
  try {
    localStorage.setItem(
      TOKEN_ORDER_STORAGE_KEY,
      JSON.stringify(batchTokenOrder.value),
    );
  } catch (error) {
    console.error("Failed to save token order:", error);
  }
};

const buildNormalizedTokenOrder = (order = batchTokenOrder.value) => {
  const validIds = new Set(tokenStore.gameTokens.map((token) => token.id));
  const normalized = [];
  const seen = new Set();

  order.forEach((tokenId) => {
    if (validIds.has(tokenId) && !seen.has(tokenId)) {
      normalized.push(tokenId);
      seen.add(tokenId);
    }
  });

  tokenStore.gameTokens.forEach((token) => {
    if (!seen.has(token.id)) {
      normalized.push(token.id);
      seen.add(token.id);
    }
  });

  return normalized;
};

const normalizeStoredTokenOrder = () => {
  const normalized = buildNormalizedTokenOrder();
  if (JSON.stringify(normalized) !== JSON.stringify(batchTokenOrder.value)) {
    batchTokenOrder.value = normalized;
    saveBatchTokenOrder();
  }
  return normalized;
};

const getManualOrderedTokens = () => {
  const order = buildNormalizedTokenOrder();
  const tokenMap = new Map(tokenStore.gameTokens.map((token) => [token.id, token]));
  return order.map((tokenId) => tokenMap.get(tokenId)).filter(Boolean);
};

const normalizeTokenIdsByBatchOrder = (tokenIds = []) => {
  const selectedIdSet = new Set(tokenIds);
  return buildNormalizedTokenOrder().filter((tokenId) =>
    selectedIdSet.has(tokenId),
  );
};

const setSelectedTokensInBatchOrder = (tokenIds = []) => {
  selectedTokens.value = normalizeTokenIdsByBatchOrder(tokenIds);
};

const sortTokensByField = (field, direction) => {
  return [...tokenStore.gameTokens].sort((tokenA, tokenB) => {
    let valueA, valueB;

    switch (field) {
      case "name":
        valueA = tokenA.name?.toLowerCase() || "";
        valueB = tokenB.name?.toLowerCase() || "";
        break;
      case "server":
        valueA = tokenA.server?.toLowerCase() || "";
        valueB = tokenB.server?.toLowerCase() || "";
        break;
      case "createdAt":
        valueA = new Date(tokenA.createdAt || 0).getTime();
        valueB = new Date(tokenB.createdAt || 0).getTime();
        break;
      case "lastUsed":
        valueA = new Date(tokenA.lastUsed || 0).getTime();
        valueB = new Date(tokenB.lastUsed || 0).getTime();
        break;
      default:
        valueA = tokenA.name?.toLowerCase() || "";
        valueB = tokenB.name?.toLowerCase() || "";
    }

    if (valueA < valueB) {
      return direction === "asc" ? -1 : 1;
    }
    if (valueA > valueB) {
      return direction === "asc" ? 1 : -1;
    }
    return 0;
  });
};

// 计算属性 - 从gameData中获取塔相关信息
const evoTowerInfo = computed(() => {
  const data = tokenStore.gameData?.evoTowerInfo || null;
  return data;
});

const weirdTowerData = computed(() => {
  return evoTowerInfo.value?.evoTower || null;
});

const currentTowerId = computed(() => {
  return weirdTowerData.value?.towerId || 0;
});

const towerEnergy = computed(() => {
  return weirdTowerData.value?.energy || 0;
});

// 排序后的游戏角色Token列表
const sortedTokens = computed(() => {
  return getManualOrderedTokens();
});

// 切换排序
const toggleSort = (field) => {
  if (sortConfig.value.field === field) {
    // 如果点击的是当前排序字段，则切换排序方向
    sortConfig.value.direction =
      sortConfig.value.direction === "asc" ? "desc" : "asc";
  } else {
    // 如果点击的是新的排序字段，则默认升序
    sortConfig.value.field = field;
    sortConfig.value.direction = "asc";
  }

  // 保存排序设置到localStorage
  localStorage.setItem("tokenSortConfig", JSON.stringify(sortConfig.value));

  batchTokenOrder.value = sortTokensByField(
    sortConfig.value.field,
    sortConfig.value.direction,
  ).map((token) => token.id);
  saveBatchTokenOrder();
  selectedTokens.value = normalizeTokenIdsByBatchOrder(selectedTokens.value);
  taskForm.selectedTokens = normalizeTokenIdsByBatchOrder(
    taskForm.selectedTokens,
  );
};

// 获取排序图标
const getSortIcon = (field) => {
  if (sortConfig.value.field !== field) return null;
  return sortConfig.value.direction === "asc" ? "↑" : "↓";
};

const moveTokenOrder = (tokenId, direction) => {
  const order = normalizeStoredTokenOrder();
  const currentIndex = order.indexOf(tokenId);
  if (currentIndex === -1) return;

  const nextIndex = currentIndex + direction;
  if (nextIndex < 0 || nextIndex >= order.length) return;

  const nextOrder = [...order];
  [nextOrder[currentIndex], nextOrder[nextIndex]] = [
    nextOrder[nextIndex],
    nextOrder[currentIndex],
  ];
  batchTokenOrder.value = nextOrder;
  saveBatchTokenOrder();
  selectedTokens.value = normalizeTokenIdsByBatchOrder(selectedTokens.value);
  selectedTokensForApply.value = normalizeTokenIdsByBatchOrder(
    selectedTokensForApply.value,
  );
  taskForm.selectedTokens = normalizeTokenIdsByBatchOrder(
    taskForm.selectedTokens,
  );
};

const tokens = computed(() => tokenStore.gameTokens);
const ismengjingActivityOpen = computed(() => {
  const day = new Date().getDay();
  return day === 0 || day === 1 || day === 3 || day === 4;
});
const isarenaActivityOpen = computed(() => {
  const hour = new Date().getHours();
  return hour >= 6 && hour < 22;
});
const getCurrentActivityWeek = computed(() => {
  const now = new Date();
  const start = new Date("2025-12-12T12:00:00"); // 起始时间：黑市周开始
  const weekDuration = 7 * 24 * 60 * 60 * 1000; // 一周毫秒数
  const cycleDuration = 3 * weekDuration; // 三周期毫秒数

  const elapsed = now - start;
  if (elapsed < 0) return null; // 活动开始前

  const cyclePosition = elapsed % cycleDuration;

  if (cyclePosition < weekDuration) {
    return "黑市周";
  } else if (cyclePosition < 2 * weekDuration) {
    return "招募周";
  } else {
    return "宝箱周";
  }
});

const isWeirdTowerActivityOpen = computed(() => {
  if (getCurrentActivityWeek.value !== "黑市周") return false;

  const now = new Date();
  const day = now.getDay();
  const hour = now.getHours();
  // 如果是周五，必须在12点之后
  if (day === 5) {
    return hour >= 12;
  }
  return true;
});

// 获取本月第四个周日的日期
const getFourthSundayOfMonth = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  // 当月第一天
  const firstDay = new Date(year, month, 1);
  const dayOfWeek = firstDay.getDay(); // 0-6

  // 计算第一个周日的日期 (1号是周日则为1，否则为 1 + 7 - dayOfWeek)
  let firstSundayDate = 1 + ((7 - dayOfWeek) % 7);

  // 仅针对2026年3月进行特殊处理
  if (year === 2026 && month === 2 && dayOfWeek === 0) {
    firstSundayDate = 8;
  }

  // 第四个周日 = 第一个周日 + 21天
  return new Date(year, month, firstSundayDate + 21);
};

const isWarGuessActivityOpen = computed(() => {
  const now = new Date();

  // 手动修正：2026年3月1日开放
  if (
    now.getFullYear() === 2026 &&
    now.getMonth() === 2 &&
    now.getDate() === 1
  ) {
    const hour = now.getHours();
    const minute = now.getMinutes();
    if (hour < 19 || (hour === 19 && minute <= 55)) return true;
  }

  const fourthSunday = getFourthSundayOfMonth();

  // 每月第四个、第五个周日开放
  const isFourthSunday = now.getDate() === fourthSunday.getDate();
  const isFifthSunday = now.getDay() === 0 && now.getDate() >= 29;
  if (!isFourthSunday && !isFifthSunday) return false;

  // 检查时间 00:00 - 19:55
  const hour = now.getHours();
  const minute = now.getMinutes();
  if (hour > 19 || (hour === 19 && minute > 55)) return false;

  return true;
});

const warGuessActivityTip = computed(() => {
  if (isWarGuessActivityOpen.value) return "";

  const fourthSunday = getFourthSundayOfMonth();
  const month = fourthSunday.getMonth() + 1;
  const date = fourthSunday.getDate();
  return `月赛助威仅在每月第四个周日 (${month}月${date}日) 和第五个周日（如有）00:00-19:55 开放`;
});

const selectedTokens = ref([]);
const tokenTaskWarnings = ref({});
const tokenTaskReasons = ref({});
const tokenStatus = ref({}); // { tokenId: 'waiting' | 'running' | 'completed' | 'failed' }
const isRunning = ref(false);
const shouldStop = ref(false);

// =====================
// Token分组管理状态
// =====================
const showGroupManageModal = ref(false);
const showGroupSelectModal = ref(false);
const selectedGroups = ref([]); // 选中的分组ID列表
const newGroupName = ref("");
const newGroupColor = ref("#1677ff");
const newGroupSelectedTokens = ref([]); // 新建分组时选中的Token ID列表
const editingGroupId = ref(null);
const editingGroupName = ref("");
const editingGroupColor = ref("");
const taskScheduleSelectedGroupIds = ref([]); // 定时任务中通过分组按钮选中的分组ID列表
const groupColors = [
  "#1677ff", // 蓝色
  "#52c41a", // 绿色
  "#faad14", // 橙色
  "#f5222d", // 红色
  "#722ed1", // 紫色
  "#13c2c2", // 青色
  "#eb2f96", // 粉色
  "#fa8c16", // 赤红色
];

// ======================
// War Guess Feature
// ======================
const showWarGuessModal = ref(false);
const warGuessList = ref([]);
const warGuessLoading = ref(false);
const warGuessCoin = ref(20);
const selectedWarGuessLegionId = ref(null);
const currentGuessCount = ref(0);

const formatPower = (power) => {
  if (!power) return "0";
  if (power >= 100000000) {
    return (power / 100000000).toFixed(2) + "亿";
  }
  if (power >= 10000) {
    return (power / 10000).toFixed(2) + "万";
  }
  return power.toString();
};

const warGuessColumns = [
  {
    type: "selection",
    multiple: false,
  },
  { title: "ID", key: "id", width: 100 },
  {
    title: "头像",
    key: "logo",
    render(row) {
      return h("img", {
        src: row.logo,
        style: { width: "30px", height: "30px", borderRadius: "50%" },
      });
    },
    width: 60,
  },
  { title: "区服", key: "serverId", width: 80 },
  { title: "俱乐部", key: "name", width: 120 },
  {
    title: "战力",
    key: "power",
    render(row) {
      return formatPower(row.power);
    },
    width: 100,
  },
  { title: "红淬", key: "quenchNum" },
  { title: "已助威", key: "guessNum" },
  {
    title: "总热度",
    key: "totalNum",
    render(row) {
      return formatPower(row.totalNum || 0);
    },
    width: 100,
  },
];

const warGuessRowProps = (row) => {
  return {
    style: "cursor: pointer",
    onClick: () => {
      selectedWarGuessLegionId.value = row.id;
    },
  };
};

const openWarGuessModal = () => {
  showWarGuessModal.value = true;
  // Reset selection
  selectedWarGuessLegionId.value = null;
  warGuessList.value = [];

  // Auto fetch if tokens selected
  if (selectedTokens.value.length > 0) {
    fetchWarGuessRank();
  }
};

const fetchWarGuessRank = async () => {
  if (selectedTokens.value.length === 0) {
    message.warning("请先选择一个账号用于获取月赛助威数据");
    return;
  }

  const tokenId = selectedTokens.value[0];
  const token = tokens.value.find((t) => t.id === tokenId);

  warGuessLoading.value = true;
  try {
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `正在使用 ${token.name} 获取月赛助威数据...`,
      type: "info",
    });

    // Ensure connection
    const status = tokenStore.getWebSocketStatus(tokenId);
    if (status !== "connected") {
      tokenStore.createWebSocketConnection(tokenId, token.token, token.wsUrl);
      await new Promise((r) => setTimeout(r, 2000)); // Wait for connection
    }

    // Fetch rank
    const res = await tokenStore.sendMessageWithPromise(
      tokenId,
      "warguess_getrank",
      { bfId: "" },
      5000,
    );

    if (res && res.list) {
      let list = [];
      if (Array.isArray(res.list)) {
        list = res.list;
      } else {
        list = Object.values(res.list);
      }

      // Sort by totalNum desc
      warGuessList.value = list
        .sort((a, b) => (b.totalNum || 0) - (a.totalNum || 0))
        .slice(0, 20);
    } else {
      message.warning("获取月赛助威数据为空");
    }
  } catch (error) {
    console.error("Fetch rank error:", error);
    message.error("获取月赛助威数据失败: " + error.message);
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `获取月赛助威数据失败: ${error.message}`,
      type: "error",
    });
  } finally {
    warGuessLoading.value = false;
  }
};

const handleWarGuessCheer = async () => {
  if (!selectedWarGuessLegionId.value) {
    message.warning("请先选择一个俱乐部");
    return;
  }
  // Close modal
  showWarGuessModal.value = false;
  // Call the batch function
  await batchWarGuessCheer(selectedWarGuessLegionId.value, warGuessCoin.value);
};

// Settings Modal State
const showSettingsModal = ref(false);
const currentSettingsTokenId = ref(null);
const currentSettingsTokenName = ref("");
const currentSettings = reactive({
  arenaFormation: 1,
  towerFormation: 1,
  bossFormation: 1,
  bossTimes: 2,
  claimBottle: true,
  payRecruit: false,
  openBox: false,
  autoDiamondBoxPaidRecruit: false,
  arenaEnable: true,
  claimHangUp: true,
  claimEmail: true,
  mondayMailCleanup: false,
  mondayNightmareStarOnce: false,
  blackMarketPurchase: true,
  blackMarketDiscountPurchase: false,
  holyBeastFragmentPurchase: false,
  whiteJadePurchase: false,
  mondayResourcePurchase: false,
  apexDailyEnable: false,
  matchRoomEnable: true,
  studyEnable: true,
  dreamEnable: true,
  genieSweepEnable: false,
  genieChallengeEnable: false,
  monthlyFishTopUpEnable: true,
  monthlyArenaTopUpEnable: true,
});

// Task Template State
const showTaskTemplateModal = ref(false);
const showApplyTemplateModal = ref(false);
const showTemplateManagerModal = ref(false);
const showAccountTemplateModal = ref(false);
const taskTemplates = ref([]);
const selectedTemplateId = ref(null);
const selectedTokensForApply = ref([]);
const currentTemplateName = ref("");
const currentTemplateId = ref(null); // 用于编辑现有模板
const currentTemplate = reactive({
  arenaFormation: 1,
  towerFormation: 1,
  bossFormation: 1,
  bossTimes: 2,
  claimBottle: true,
  payRecruit: false,
  openBox: false,
  autoDiamondBoxPaidRecruit: false,
  arenaEnable: true,
  claimHangUp: true,
  claimEmail: true,
  mondayMailCleanup: false,
  mondayNightmareStarOnce: false,
  blackMarketPurchase: true,
  blackMarketDiscountPurchase: false,
  holyBeastFragmentPurchase: false,
  whiteJadePurchase: false,
  mondayResourcePurchase: false,
  apexDailyEnable: false,
  matchRoomEnable: true,
  studyEnable: true,
  dreamEnable: true,
  genieSweepEnable: false,
  genieChallengeEnable: false,
  monthlyFishTopUpEnable: true,
  monthlyArenaTopUpEnable: true,
});

// Account Template References
const accountTemplateReferences = ref([]);
const filteredAccountTemplates = ref([]);
const selectedTemplateForFilter = ref(null);

// Computed for Apply Template
const isAllSelectedForApply = computed(() => {
  return (
    selectedTokensForApply.value.length === sortedTokens.value.length &&
    sortedTokens.value.length > 0
  );
});

const isIndeterminateForApply = computed(() => {
  return (
    selectedTokensForApply.value.length > 0 &&
    selectedTokensForApply.value.length < sortedTokens.value.length
  );
});

// Computed for Template Manager
const filteredTaskTemplates = computed(() => {
  return taskTemplates.value;
});

// Helper Modal State
const showHelperModal = ref(false);
const helperType = ref("box"); // 'box' | 'fish' | 'recruit'
const helperSettings = reactive({
  boxType: 2001,
  fishType: 1,
  count: 100,
  targetPoints: 1000,
});

const showSmartBoxWeeklyModal = ref(false);
const smartBoxWeeklySettings = reactive({
  smartBoxTypes: [2002, 2003, 2004],
  smartBoxGroupCount: 1,
  rewardChoice: 1,
});

const showHeroLevelUpgradeModal = ref(false);
const heroLevelUpgradeForm = reactive({
  heroIds: [Number(Object.keys(HERO_DICT)[0])],
  targetLevel: 50,
});
const heroLevelUpgradeHeroOptions = Object.entries(HERO_DICT).map(
  ([heroId, hero]) => ({
    label: `${hero.name} (${hero.type})`,
    value: Number(heroId),
  }),
);
const redFragmentPrimaryHeroOptions = heroLevelUpgradeHeroOptions.filter(
  (option) => option.value >= 101 && option.value < 200,
);
const redFragmentSecondaryHeroOptions = computed(() =>
  redFragmentPrimaryHeroOptions.filter(
    (option) => option.value !== batchSettings.universalRedPrimaryHeroId,
  ),
);
const orangeFragmentHeroOptions = heroLevelUpgradeHeroOptions.filter(
  (option) => option.value >= 201 && option.value < 300,
);
const heroLevelUpgradeFactionOptions = [
  { label: "魏国", value: "魏国" },
  { label: "蜀国", value: "蜀国" },
  { label: "吴国", value: "吴国" },
  { label: "群雄", value: "群雄" },
];
const heroLevelUpgradeLevelOptions = Array.from({ length: 120 }, (_, index) => {
  const level = (index + 1) * 50;
  return { label: `${level}级`, value: level };
});

const getHeroIdsByFaction = (faction) =>
  heroLevelUpgradeHeroOptions
    .filter((option) => HERO_DICT[option.value]?.type === faction)
    .map((option) => option.value);

const isHeroFactionSelected = (faction) => {
  const factionHeroIds = getHeroIdsByFaction(faction);
  return (
    factionHeroIds.length > 0 &&
    factionHeroIds.every((heroId) => heroLevelUpgradeForm.heroIds.includes(heroId))
  );
};

const toggleHeroFaction = (faction) => {
  const factionHeroIds = getHeroIdsByFaction(faction);
  const selectedHeroIds = new Set(heroLevelUpgradeForm.heroIds);
  const shouldRemove = factionHeroIds.every((heroId) => selectedHeroIds.has(heroId));

  factionHeroIds.forEach((heroId) => {
    if (shouldRemove) {
      selectedHeroIds.delete(heroId);
    } else {
      selectedHeroIds.add(heroId);
    }
  });

  heroLevelUpgradeForm.heroIds = heroLevelUpgradeHeroOptions
    .map((option) => option.value)
    .filter((heroId) => selectedHeroIds.has(heroId));
};

const openHeroLevelUpgradeModal = () => {
  if (selectedTokens.value.length === 0) {
    message.warning("请先选择至少一个账号");
    return;
  }

  showHeroLevelUpgradeModal.value = true;
};

const executeHeroLevelUpgrade = async () => {
  const { heroIds, targetLevel } = heroLevelUpgradeForm;
  if (heroIds.length === 0) {
    message.warning("请至少选择一个武将");
    return;
  }
  if (!Number.isInteger(targetLevel) || targetLevel % 50 !== 0) {
    message.warning("目标等级必须是50的整数倍");
    return;
  }

  showHeroLevelUpgradeModal.value = false;
  await batchHeroLevelUpgrade(heroIds, targetLevel);
};

const helperModalTitle = computed(() => {
  const titles = {
    box: "批量开宝箱",
    fish: "批量钓鱼",
    recruit: "批量招募",
    pointsBox: "按积分开箱",
  };
  return titles[helperType.value] || "批量助手";
});

// Batch Settings State
const showBatchSettingsModal = ref(false);
const showAltSettingsModal = ref(false);

const defaultDreamPurchaseList = [];
for (const merchantId in goldItemsConfig) {
  goldItemsConfig[merchantId].forEach((index) => {
    defaultDreamPurchaseList.push(`${merchantId}-${index}`);
  });
}

const createDefaultBlackMarketPurchaseList = () => defaultBlackMarketPurchaseList.map(item => ({ ...item }));
const blackMarketItemOptions = blackMarketItemCatalog.map(item => ({ label: item.label, value: item.itemId }));
const batchSettings = reactive({
  saltBattle: { ...DEFAULT_SALT_BATTLE_SETTINGS },
  weirdTowerClimbCount: DEFAULT_WEIRD_TOWER_CLIMB_COUNT,
  blackMarketPurchaseList: createDefaultBlackMarketPurchaseList(),
  legionId: null,
  crystalHeroId: 107,
  crystalLockAttribute: true,
  equipmentUpgradeHeroId: 107,
  feudatoryRescueTokenId: null,
  altRefineHeroId: 107,
  altRefineLimit: 1000,
  altRefineCustom: false,
  altRefineAttrs: [1, 9, 14],
  altRefineMinColor: 6,
  altRefineCountEnabled: false,
  altRefineCount: 1,
  altRefineCountAttr: 9,
  pearlFishAutoUpgrade: true,
  petMergeMaxColor: 4,
  fishReplacementHeroId: 107,
  awakeningHeroIds: [],
  useUniversalRed: true,
  useUniversalOrange: true,
  universalRedPrimaryHeroId: 107,
  universalRedSecondaryHeroId: 106,
  universalOrangeHeroId: 210,
  dreamPurchaseList: defaultDreamPurchaseList,
  redemptionCodeMode: "default",
  customRedemptionCodes: "",
  blackMarketDiscounts: { ...DEFAULT_BLACK_MARKET_DISCOUNTS },
  blackMarketRefreshCount: DEFAULT_BLACK_MARKET_REFRESH_COUNT,
  jianghuBlackMarketPurchases: { ...DEFAULT_JIANGHU_BLACK_MARKET_PURCHASES },
  weeklyRewardChoices: { box: 1, recruit: 1, blackMarket: 1 },
  boxCount: 100,
  fishCount: 100,
  goldenCheerLegionId: null,
  goldenCheerPhase: "",
  recruitCount: 100,
  defaultBoxType: 2001,
  defaultFishType: 1,
  targetBoxPoints: 1000,
  receiverId: "",
  password: "",
  // 失败账号在首轮之后最多补跑几轮
  retryRounds: DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS,
  // 延迟配置（毫秒）
  commandDelay: 500, // 命令间延迟
  taskDelay: 500, // 任务间延迟
  actionDelay: 750, // 一般操作延迟（开箱、钓鱼、招募等）
  battleDelay: 500, // 战斗延迟
  refreshDelay: 1000, // 刷新延迟
  longDelay: 3000, // 长延迟（功法赠送等）
  // 其他配置
  maxActive: 2,
  connectionTimeout: 10000,
  reconnectDelay: 1000,
  maxLogEntries: 1000,
  // 页面刷新配置
  enableRefresh: false,
  refreshType: "interval", // 'interval' | 'cron'
  refreshInterval: 360, // 分钟（interval 模式）
  refreshCronExpression: "", // cron 模式表达式
  refreshMaxStaleHours: 0, // 兜底：距上次刷新超过 N 小时强制刷一次；0 关闭
  enableMissedTaskReExecution: false, // 定时任务漏执行后是否自动补做
  // 推送通知配置
  wxpusherEnabled: false,
  wxpusherAppToken: "",
  wxpusherUids: "",
  pushplusEnabled: false,
  pushplusToken: "",
});

const normalizeWarehouseItemSettings = () => {
  const redHeroIds = redFragmentPrimaryHeroOptions.map((option) => option.value);
  const orangeHeroIds = orangeFragmentHeroOptions.map((option) => option.value);
  if (!redHeroIds.includes(Number(batchSettings.universalRedPrimaryHeroId))) {
    batchSettings.universalRedPrimaryHeroId = 107;
  } else {
    batchSettings.universalRedPrimaryHeroId = Number(
      batchSettings.universalRedPrimaryHeroId,
    );
  }
  if (
    !redHeroIds.includes(Number(batchSettings.universalRedSecondaryHeroId)) ||
    Number(batchSettings.universalRedSecondaryHeroId) ===
      batchSettings.universalRedPrimaryHeroId
  ) {
    batchSettings.universalRedSecondaryHeroId =
      [106, 107, ...redHeroIds].find(
        (heroId) => heroId !== batchSettings.universalRedPrimaryHeroId,
      ) || batchSettings.universalRedPrimaryHeroId;
  } else {
    batchSettings.universalRedSecondaryHeroId = Number(
      batchSettings.universalRedSecondaryHeroId,
    );
  }
  if (!orangeHeroIds.includes(Number(batchSettings.universalOrangeHeroId))) {
    batchSettings.universalOrangeHeroId = 210;
  } else {
    batchSettings.universalOrangeHeroId = Number(
      batchSettings.universalOrangeHeroId,
    );
  }
  batchSettings.useUniversalRed = batchSettings.useUniversalRed !== false;
  batchSettings.useUniversalOrange = batchSettings.useUniversalOrange !== false;
};

const normalizeEquipmentUpgradeSettings = () => {
  const heroId = Number(batchSettings.equipmentUpgradeHeroId);
  batchSettings.equipmentUpgradeHeroId = HERO_DICT[heroId] ? heroId : 107;
};

const normalizeFishReplacementSettings = () => {
  const heroId = Number(batchSettings.fishReplacementHeroId);
  batchSettings.fishReplacementHeroId = HERO_DICT[heroId] ? heroId : 107;
};

const normalizeAwakeningSettings = () => {
  const redHeroIds = new Set(
    redFragmentPrimaryHeroOptions.map((option) => option.value),
  );
  batchSettings.awakeningHeroIds = [
    ...new Set((batchSettings.awakeningHeroIds || []).map(Number)),
  ].filter((heroId) => redHeroIds.has(heroId));
};

watch(
  () => batchSettings.universalRedPrimaryHeroId,
  (primaryHeroId) => {
    if (batchSettings.universalRedSecondaryHeroId !== primaryHeroId) return;
    batchSettings.universalRedSecondaryHeroId =
      [
        106,
        107,
        ...redFragmentPrimaryHeroOptions.map((option) => option.value),
      ].find((heroId) => heroId !== primaryHeroId) || primaryHeroId;
  },
);

// Load batch settings from localStorage
const loadBatchSettings = () => {
  try {
    const saved = localStorage.getItem("batchSettings");
    if (saved) {
      const parsed = JSON.parse(saved);
      Object.assign(batchSettings, parsed);
      batchSettings.saltBattle = { ...DEFAULT_SALT_BATTLE_SETTINGS, ...(parsed.saltBattle || {}) };
    }
    batchSettings.cheerShopPurchases = { ...(batchSettings.cheerShopPurchases || {}) };
    batchSettings.weirdTowerClimbCount = normalizeWeirdTowerClimbCount(batchSettings.weirdTowerClimbCount);
    batchSettings.retryRounds = normalizeScheduledTaskRetryRounds(batchSettings.retryRounds);
    batchSettings.blackMarketPurchaseList = normalizeBlackMarketPurchaseList(batchSettings.blackMarketPurchaseList);
    const normalizedBlackMarket = normalizeBlackMarketSettings(batchSettings);
    batchSettings.blackMarketDiscounts =
      normalizedBlackMarket.blackMarketDiscounts;
    batchSettings.blackMarketRefreshCount =
      normalizedBlackMarket.blackMarketRefreshCount;
    const normalizedRedemptionCodes =
      normalizeRedemptionCodeSettings(batchSettings);
    batchSettings.redemptionCodeMode =
      normalizedRedemptionCodes.redemptionCodeMode;
    batchSettings.customRedemptionCodes =
      normalizedRedemptionCodes.customRedemptionCodes;
    batchSettings.jianghuBlackMarketPurchases = normalizeJianghuBlackMarketPurchases(batchSettings.jianghuBlackMarketPurchases);
    batchSettings.weeklyRewardChoices = Object.fromEntries(["box", "recruit", "blackMarket"].map(key => [key, normalizeWeeklyRewardChoice(batchSettings.weeklyRewardChoices?.[key])]));
    normalizeWarehouseItemSettings();
    normalizeEquipmentUpgradeSettings();
    normalizeFishReplacementSettings();
    normalizeAwakeningSettings();
    delete batchSettings.blackMarketPurchaseMode;
  } catch (error) {
    console.error("Failed to load batch settings:", error);
  }
};

// Save batch settings to localStorage
const saveBatchSettings = () => {
  try {
    batchSettings.weirdTowerClimbCount = normalizeWeirdTowerClimbCount(batchSettings.weirdTowerClimbCount);
    batchSettings.retryRounds = normalizeScheduledTaskRetryRounds(batchSettings.retryRounds);
    batchSettings.blackMarketPurchaseList = normalizeBlackMarketPurchaseList(batchSettings.blackMarketPurchaseList);
    const normalizedBlackMarket = normalizeBlackMarketSettings(batchSettings);
    batchSettings.blackMarketDiscounts =
      normalizedBlackMarket.blackMarketDiscounts;
    batchSettings.blackMarketRefreshCount =
      normalizedBlackMarket.blackMarketRefreshCount;
    const normalizedRedemptionCodes =
      normalizeRedemptionCodeSettings(batchSettings);
    batchSettings.redemptionCodeMode =
      normalizedRedemptionCodes.redemptionCodeMode;
    batchSettings.customRedemptionCodes =
      normalizedRedemptionCodes.customRedemptionCodes;
    batchSettings.jianghuBlackMarketPurchases = normalizeJianghuBlackMarketPurchases(batchSettings.jianghuBlackMarketPurchases);
    batchSettings.weeklyRewardChoices = Object.fromEntries(["box", "recruit", "blackMarket"].map(key => [key, normalizeWeeklyRewardChoice(batchSettings.weeklyRewardChoices?.[key])]));
    normalizeWarehouseItemSettings();
    normalizeEquipmentUpgradeSettings();
    normalizeFishReplacementSettings();
    normalizeAwakeningSettings();
    delete batchSettings.blackMarketPurchaseMode;
    localStorage.setItem("batchSettings", JSON.stringify(batchSettings));
    message.success(showAltSettingsModal.value ? "小号全局配置已保存" : "全局任务设置已保存");
    showBatchSettingsModal.value = false;
    showAltSettingsModal.value = false;
  } catch (error) {
    console.error("Failed to save batch settings:", error);
    message.error("保存设置失败");
  }
};

const resetBlackMarketDiscounts = () => {
  batchSettings.blackMarketDiscounts = { ...DEFAULT_BLACK_MARKET_DISCOUNTS };
};

// Open batch settings modal
const openBatchSettings = () => {
  showAltSettingsModal.value = false;
  loadBatchSettings();
  showBatchSettingsModal.value = true;
};

const openAltSettings = () => {
  loadBatchSettings();
  showBatchSettingsModal.value = false;
  showAltSettingsModal.value = true;
};

// Load settings on component mount
loadBatchSettings();
batchSettings.cheerShopPurchases ||= {};

// ======================
// Legacy Gift Feature
// ======================

// Legacy Gift Modal State
const showLegacyGiftModal = ref(false);
const recipientIdInput = ref("");
const recipientIdError = ref("");
const recipientInfo = ref(null);
const isQueryingRecipient = ref(false);
const giftQuantity = ref(10);
const securityPassword = ref(""); // 安全密码
// 头像加载状态
const isAvatarLoading = ref(false);
const avatarLoadError = ref(false);

// ======================
// Scheduled Tasks Feature
// ======================

// Scheduled Tasks State Management
const scheduledTasks = ref([]); // List of all scheduled tasks
const showTaskModal = ref(false); // Control the visibility of the add/edit task modal
const showTasksModal = ref(false); // Control the visibility of the tasks list modal
const editingTask = ref(null); // Currently editing task

const createScheduledTaskConfig = (config = {}) => ({
  batchSaltBattle: { ...DEFAULT_SALT_BATTLE_SETTINGS, ...batchSettings.saltBattle, ...config.batchSaltBattle },
  batchGoldenCheer: { legionId: config.batchGoldenCheer?.legionId ?? batchSettings.goldenCheerLegionId, expectedPhase: config.batchGoldenCheer?.expectedPhase ?? batchSettings.goldenCheerPhase },
  batchSmartBoxWeekly: {
    rewardChoice: normalizeWeeklyRewardChoice(config.batchSmartBoxWeekly?.rewardChoice ?? batchSettings.weeklyRewardChoices.box),
    smartBoxTypes: Array.isArray(config.batchSmartBoxWeekly?.smartBoxTypes)
      ? [...config.batchSmartBoxWeekly.smartBoxTypes]
      : [2002, 2003, 2004],
    smartBoxGroupCount:
      Math.min(
        4,
        Math.max(
          1,
          Math.trunc(
            Number(config.batchSmartBoxWeekly?.smartBoxGroupCount) || 1,
          ),
        ),
      ),
  },
  batchSmartBlackMarketWeekly: {
    rewardChoice: normalizeWeeklyRewardChoice(config.batchSmartBlackMarketWeekly?.rewardChoice ?? batchSettings.weeklyRewardChoices.blackMarket),
    purchases: normalizeJianghuBlackMarketPurchases(config.batchSmartBlackMarketWeekly?.purchases ?? batchSettings.jianghuBlackMarketPurchases),
  },
  batchSmartRecruitWeekly: {
    rewardChoice: normalizeWeeklyRewardChoice(config.batchSmartRecruitWeekly?.rewardChoice ?? batchSettings.weeklyRewardChoices.recruit),
    startCount: 360,
    totalCount: 400,
    roundCount: Math.min(
      4,
      Math.max(
        1,
        Math.trunc(
          Number(config.batchSmartRecruitWeekly?.roundCount) || 1,
        ),
      ),
    ),
  },
});

const taskForm = reactive({
  name: "", // Task name
  runType: "daily", // 'daily' or 'cron'
  runTime: null, // Daily run time (HH:mm format)
  cronExpression: "", // Cron expression for complex scheduling
  selectedTokens: [], // Selected token IDs
  selectedTasks: [], // Selected task function names
  taskConfig: createScheduledTaskConfig(),
  legacyExcludedTokens: [], // Token IDs skipped by legacy tasks
  retryRounds: DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS, // Rounds after the first attempt
  enabled: true, // Whether the task is enabled
});

// The rounds that really apply to the task in the form.
const effectiveTaskRetryRounds = computed(() => getScheduledTaskRetryRounds(taskForm));

const integratedDailyTaskNames = ["claimHangUpRewardsFiveTimes"];
const legacyTaskNames = [
  "batchLegacyClaim",
  "batchLegacyBeginHangUp",
  "batchLegacyClaimChargeReward",
  "batchLegacyGiftSendEnhanced",
  "batchLegacyFullGift",
];

const isLegacyTaskName = (taskName) => legacyTaskNames.includes(taskName);

const hasLegacyTaskSelected = computed(() =>
  taskForm.selectedTasks.some((taskName) => isLegacyTaskName(taskName)),
);

const hasSmartBoxWeeklySelected = computed(() =>
  taskForm.selectedTasks.includes("batchSmartBoxWeekly"),
);

const hasSmartBlackMarketWeeklySelected = computed(() => taskForm.selectedTasks.includes("batchSmartBlackMarketWeekly"));
const hasSmartRecruitWeeklySelected = computed(() =>
  taskForm.selectedTasks.includes("batchSmartRecruitWeekly"),
);

const syncTokenIdListOrder = (getValue, setValue) => {
  const current = getValue();
  const normalized = normalizeTokenIdsByBatchOrder(current);
  if (JSON.stringify(current) !== JSON.stringify(normalized)) {
    setValue(normalized);
  }
};

watch(
  () => tokenStore.gameTokens.map((token) => token.id),
  () => {
    normalizeStoredTokenOrder();
    syncTokenIdListOrder(
      () => selectedTokens.value,
      (orderedIds) => {
        selectedTokens.value = orderedIds;
      },
    );
    syncTokenIdListOrder(
      () => selectedTokensForApply.value,
      (orderedIds) => {
        selectedTokensForApply.value = orderedIds;
      },
    );
    syncTokenIdListOrder(
      () => taskForm.selectedTokens,
      (orderedIds) => {
        taskForm.selectedTokens = orderedIds;
      },
    );
    syncTokenIdListOrder(
      () => taskForm.legacyExcludedTokens,
      (orderedIds) => {
        taskForm.legacyExcludedTokens = orderedIds.filter((id) =>
          taskForm.selectedTokens.includes(id),
        );
      },
    );
  },
  { immediate: true },
);

watch(
  selectedTokens,
  () =>
    syncTokenIdListOrder(
      () => selectedTokens.value,
      (orderedIds) => {
        selectedTokens.value = orderedIds;
      },
    ),
  { deep: true },
);

watch(
  selectedTokensForApply,
  () =>
    syncTokenIdListOrder(
      () => selectedTokensForApply.value,
      (orderedIds) => {
        selectedTokensForApply.value = orderedIds;
      },
    ),
  { deep: true },
);

watch(
  () => taskForm.selectedTokens,
  () => {
    syncTokenIdListOrder(
      () => taskForm.selectedTokens,
      (orderedIds) => {
        taskForm.selectedTokens = orderedIds;
      },
    );
    taskForm.legacyExcludedTokens = normalizeTokenIdsByBatchOrder(
      taskForm.legacyExcludedTokens.filter((id) =>
        taskForm.selectedTokens.includes(id),
      ),
    );
  },
  { deep: true },
);

watch(
  () => taskForm.selectedTasks,
  () => {
    if (!hasLegacyTaskSelected.value) {
      taskForm.legacyExcludedTokens = [];
    }
  },
  { deep: true },
);

// 定时任务沿用现有分组；即时操作恢复经典标签页。
const taskGroupDefinitions = computed(() => groupTaskCatalog(availableTasks).filter(group => group.name !== 'other').map(group => ({ ...group, tasks: group.tasks.map(task => task.value) })));
const groupedAvailableTasks = computed(() => Object.fromEntries(groupTaskCatalog(availableTasks).map(group => [group.name, group.tasks])));
const showCheerShopModal = ref(false);

const legacyExcludableTokens = computed(() => {
  const selectedTokenIds = new Set(taskForm.selectedTokens);
  return sortedTokens.value.filter((token) => selectedTokenIds.has(token.id));
});

const selectAllLegacyExcludedTokens = () => {
  taskForm.legacyExcludedTokens = normalizeTokenIdsByBatchOrder(
    legacyExcludableTokens.value.map((token) => token.id),
  );
};

const clearLegacyExcludedTokens = () => {
  taskForm.legacyExcludedTokens = [];
};

// Cron表达式解析相关变量
const cronValidation = ref({ valid: true, message: "" });
const cronNextRuns = ref([]);

// 自动刷新 cron 表达式的独立校验状态（与任务表单互不影响）
const refreshCronValidation = ref({ valid: true, message: "" });
const refreshCronNextRuns = ref([]);

const parseRefreshCronExpression = (expression) => {
  const validation = validateCronExpression(expression);
  refreshCronValidation.value = validation;
  if (!validation.valid) {
    refreshCronNextRuns.value = [];
    return;
  }
  const cronParts = expression.split(" ").filter(Boolean);
  const [m, h, dom, mon, dow] = cronParts;
  refreshCronNextRuns.value = calculateNextRuns(m, h, dom, mon, dow, 5);
};

// 监听 batchSettings 中刷新 cron 表达式的变化，自动刷新预览
watch(
  () => batchSettings.refreshCronExpression,
  (val) => {
    if (val) parseRefreshCronExpression(val);
    else {
      refreshCronValidation.value = { valid: true, message: "" };
      refreshCronNextRuns.value = [];
    }
  },
  { immediate: true },
);

// 注: availableTasks、taskColumns 已从 @/utils/batch 导入

// ======================
// Scheduled Tasks Storage
// ======================

// Track executing tasks for UI loading state
const executingTaskIds = ref([]);

// Manual execute task
const manualExecuteTask = async (task) => {
  if (executingTaskIds.value.includes(task.id)) return;

  // Reset stop flag if not running, to allow manual execution
  if (!isRunning.value && shouldStop.value) {
    shouldStop.value = false;
  }

  executingTaskIds.value.push(task.id);
  try {
    message.info(`开始执行任务: ${task.name}`);
    await executeScheduledTask(task);
    message.success(`任务 ${task.name} 执行完成`);
  } catch (e) {
    console.error(`执行任务 ${task.name} 失败:`, e);
    message.error(`任务 ${task.name} 执行失败`);
  } finally {
    executingTaskIds.value = executingTaskIds.value.filter(
      (id) => id !== task.id,
    );
  }
};

// Load scheduled tasks from localStorage
const loadScheduledTasks = () => {
  try {
    const saved = localStorage.getItem("scheduledTasks");

    if (saved) {
      const parsed = JSON.parse(saved);

      // Ensure we have an array
      scheduledTasks.value = Array.isArray(parsed) ? parsed : [];
    } else {
      scheduledTasks.value = [];
    }
  } catch (error) {
    console.error("Failed to load scheduled tasks:", error);
    scheduledTasks.value = [];
  }
};

// Save scheduled tasks to localStorage
const saveScheduledTasks = () => {
  try {
    const dataToSave = JSON.stringify(scheduledTasks.value);

    localStorage.setItem("scheduledTasks", dataToSave);
    // Verify save was successful
    const saved = localStorage.getItem("scheduledTasks");
  } catch (error) {
    console.error("Failed to save scheduled tasks:", error);
  }
};

// ======================
// 定时任务执行历史 & 漏执行检测
// ======================

const MISSED_EXECUTION_TOLERANCE_MS = 15 * 60 * 1000;     // 15分钟容忍窗口
const MISSED_EXECUTION_MAX_STALE_MS = 2 * 60 * 60 * 1000; // 超过2小时只通知不补执行
const MAX_TASK_DURATION_MS = 2 * 60 * 60 * 1000;          // 单次任务最长允许执行2小时（实际批量约1.5h，留余量）

const taskExecutionHistory = ref({});

const loadTaskExecutionHistory = () => {
  try {
    const saved = localStorage.getItem("taskExecutionHistory");
    if (saved) {
      taskExecutionHistory.value = JSON.parse(saved);
    }
  } catch (error) {
    console.error("Failed to load task execution history:", error);
    taskExecutionHistory.value = {};
  }
};

const saveTaskExecutionHistory = () => {
  try {
    localStorage.setItem("taskExecutionHistory", JSON.stringify(taskExecutionHistory.value));
  } catch (error) {
    console.error("Failed to save task execution history:", error);
  }
};

// 记录定时任务执行成功
const recordTaskExecution = (taskId) => {
  taskExecutionHistory.value[taskId] = {
    ...taskExecutionHistory.value[taskId],
    lastSuccessfulExecution: new Date().toISOString(),
    executionCount: (taskExecutionHistory.value[taskId]?.executionCount || 0) + 1,
    isReExecuting: false,
  };
  saveTaskExecutionHistory();
};

// 清理超过48小时的 missed_ localStorage key
const cleanupStaleMissedKeys = () => {
  const twoDaysAgo = new Date();
  twoDaysAgo.setHours(twoDaysAgo.getHours() - 48);

  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key && key.startsWith("missed_")) {
      // key 格式: missed_{taskId}_{ISO timestamp}
      const lastUnderscoreIdx = key.lastIndexOf("_");
      if (lastUnderscoreIdx > 7) {
        const dateStr = key.substring(lastUnderscoreIdx + 1);
        try {
          const keyDate = new Date(decodeURIComponent(dateStr));
          if (!isNaN(keyDate.getTime()) && keyDate < twoDaysAgo) {
            localStorage.removeItem(key);
          }
        } catch {
          localStorage.removeItem(key);
        }
      }
    }
  }
};

// 检测漏执行的定时任务
const checkMissedExecutions = async () => {
  if (!batchSettings.enableMissedTaskReExecution) {
    return;
  }

  const now = new Date();

  for (const task of scheduledTasks.value) {
    if (!task.enabled) continue;
    if (taskExecutionHistory.value[task.id]?.isReExecuting) continue;

    // 计算最近一次应执行的时间
    const lastExpectedTime = calculateLastExpectedExecutionTime(task, now);
    if (!lastExpectedTime) continue;

    const lastSuccessful = taskExecutionHistory.value[task.id]?.lastSuccessfulExecution;
    const lastSuccessfulDate = lastSuccessful ? new Date(lastSuccessful) : null;

    // 如果上次执行时间 >= 上次应执行时间，说明没有漏执行
    if (lastSuccessfulDate && lastSuccessfulDate >= lastExpectedTime) {
      continue;
    }

    // 任务正在运行（已开始本周期且仍在合理执行时长内），跳过；超出 MAX_TASK_DURATION_MS 视为崩溃由后续逻辑兜底
    const lastStarted = taskExecutionHistory.value[task.id]?.lastStartedAt;
    const lastStartedDate = lastStarted ? new Date(lastStarted) : null;
    if (
      lastStartedDate &&
      lastStartedDate >= lastExpectedTime &&
      now.getTime() - lastStartedDate.getTime() < MAX_TASK_DURATION_MS
    ) {
      continue;
    }

    const timeSinceExpected = now.getTime() - lastExpectedTime.getTime();

    // 还在容忍窗口内，scheduler 可能还会正常触发
    if (timeSinceExpected < MISSED_EXECUTION_TOLERANCE_MS) {
      continue;
    }

    // 去重：避免同一漏执行重复处理
    const missedKey = `missed_${task.id}_${encodeURIComponent(lastExpectedTime.toISOString())}`;
    if (localStorage.getItem(missedKey)) continue;
    localStorage.setItem(missedKey, "1");

    const canReExecuteByStale =
      timeSinceExpected <= MISSED_EXECUTION_MAX_STALE_MS;
    const willReExecute = canReExecuteByStale;

    // 发送漏执行通知
    const { title, content } = formatMissedExecutionNotification(task, lastExpectedTime, now, willReExecute);
    await sendNotifications(title, content);

    addLog({
      time: new Date().toLocaleTimeString(),
      message: `=== 检测到定时任务 ${task.name} 漏执行 (预期 ${lastExpectedTime.toLocaleTimeString()}, 延迟 ${Math.round(timeSinceExpected / 60000)}分钟) ===`,
      type: "warning",
    });

    if (willReExecute) {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `=== 补执行定时任务: ${task.name} ===`,
        type: "info",
      });

      taskExecutionHistory.value[task.id] = {
        ...taskExecutionHistory.value[task.id],
        isReExecuting: true,
        lastMissedAt: now.toISOString(),
        missedCount: (taskExecutionHistory.value[task.id]?.missedCount || 0) + 1,
      };
      saveTaskExecutionHistory();

      await executeScheduledTask(task);
    } else {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `=== 定时任务 ${task.name} 漏执行时间过久(>2小时)，仅发送通知不补执行 ===`,
        type: "warning",
      });
    }
  }
};

// Open task modal for adding new task
const openTaskModal = () => {
  editingTask.value = null;
  Object.assign(taskForm, {
    name: "",
    runType: "daily",
    runTime: undefined,
    cronExpression: "",
    selectedTokens: [],
    selectedTasks: [],
    taskConfig: createScheduledTaskConfig(),
    legacyExcludedTokens: [],
    retryRounds: DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS,
    enabled: true,
  });
  taskScheduleSelectedGroupIds.value = [];
  showTaskModal.value = true;
};

// Edit existing task
const editTask = (task) => {
  editingTask.value = task;
  const taskData = { ...task };
  if (
    task.runType === "daily" &&
    task.runTime &&
    typeof task.runTime === "string"
  ) {
    const [hours, minutes] = task.runTime.split(":").map(Number);
    const now = new Date();
    taskData.runTime = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      hours,
      minutes,
    );
  }
  taskData.selectedTokens = normalizeTokenIdsByBatchOrder(
    taskData.selectedTokens || [],
  );
  taskData.taskConfig = createScheduledTaskConfig(taskData.taskConfig || {});
  taskData.legacyExcludedTokens = normalizeTokenIdsByBatchOrder(
    taskData.legacyExcludedTokens || [],
  ).filter((tokenId) => taskData.selectedTokens.includes(tokenId));
  taskData.retryRounds = normalizeScheduledTaskRetryRounds(taskData.retryRounds);
  Object.assign(taskForm, taskData);
  taskScheduleSelectedGroupIds.value = [];
  showTaskModal.value = true;
};

// 注: validateCronExpression 已从 @/utils/batch 导入

// Parse cron expression and calculate next execution times
const parseCronExpression = (expression) => {
  // Validate the expression first
  const validation = validateCronExpression(expression);
  cronValidation.value = validation;

  if (!validation.valid) {
    cronNextRuns.value = [];
    return;
  }

  // Parse the expression and calculate next runs
  const cronParts = expression.split(" ").filter(Boolean);
  const [minuteField, hourField, dayOfMonthField, monthField, dayOfWeekField] =
    cronParts;

  // Calculate next 5 execution times
  const nextRuns = calculateNextRuns(
    minuteField,
    hourField,
    dayOfMonthField,
    monthField,
    dayOfWeekField,
    5,
  );
  cronNextRuns.value = nextRuns;
};

// 注: calculateNextRuns 已从 @/utils/batch 导入

// Save task (create or update)
const saveTask = () => {
  if (!taskForm.name) {
    message.warning("请输入任务名称");
    return;
  }

  if (taskForm.runType === "daily" && !taskForm.runTime) {
    message.warning("请选择运行时间");
    return;
  }

  if (taskForm.runType === "cron") {
    if (!taskForm.cronExpression) {
      message.warning("请输入Cron表达式");
      return;
    }

    // Validate cron expression
    const validation = validateCronExpression(taskForm.cronExpression);
    if (!validation.valid) {
      message.warning(validation.message);
      return;
    }
  }

  if (taskForm.selectedTokens.length === 0) {
    message.warning("请选择至少一个账号");
    return;
  }

  if (taskForm.selectedTasks.length === 0) {
    message.warning("请选择至少一个任务");
    return;
  }

  if (taskForm.selectedTasks.includes("batchGoldenCheer") && (!Number(taskForm.taskConfig.batchGoldenCheer.legionId) || !taskForm.taskConfig.batchGoldenCheer.expectedPhase)) {
    message.warning("请刷新黄金天宫俱乐部列表并选择助威目标");
    return;
  }

  // Format runTime as string for storage
  let formattedRunTime = null;
  if (taskForm.runType === "daily" && taskForm.runTime) {
    const time = new Date(taskForm.runTime);
    formattedRunTime = time.toLocaleTimeString("zh-CN", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const taskData = {
    id: editingTask.value?.id || "task_" + Date.now(),
    name: taskForm.name,
    runType: taskForm.runType,
    runTime: formattedRunTime,
    cronExpression: taskForm.runType === "cron" ? taskForm.cronExpression : "",
    selectedTokens: normalizeTokenIdsByBatchOrder(taskForm.selectedTokens),
    selectedTasks: [...taskForm.selectedTasks],
    taskConfig: createScheduledTaskConfig(taskForm.taskConfig),
    legacyExcludedTokens: normalizeTokenIdsByBatchOrder(
      taskForm.legacyExcludedTokens,
    ).filter((tokenId) => taskForm.selectedTokens.includes(tokenId)),
    retryRounds: normalizeScheduledTaskRetryRounds(taskForm.retryRounds),
    enabled: taskForm.enabled,
  };

  let isNew = !editingTask.value;

  if (editingTask.value) {
    // Update existing task
    const index = scheduledTasks.value.findIndex(
      (t) => t.id === editingTask.value.id,
    );
    if (index !== -1) {
      scheduledTasks.value[index] = taskData;
    }
  } else {
    // Add new task
    scheduledTasks.value.push(taskData);
  }

  saveScheduledTasks();

  // Add log entry for task save
  addTaskSaveLog(taskData, isNew, addLog);

  showTaskModal.value = false;
  message.success("定时任务已保存");
};

// Delete task
const deleteTask = (taskId) => {
  const task = scheduledTasks.value.find((t) => t.id === taskId);
  if (task) {
    scheduledTasks.value = scheduledTasks.value.filter((t) => t.id !== taskId);
    saveScheduledTasks();
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `=== 定时任务 ${task.name} 已删除 ===`,
      type: "info",
    });
    message.success("定时任务已删除");
  }
};

// Toggle task enabled state
const toggleTaskEnabled = (taskId, enabled) => {
  const task = scheduledTasks.value.find((t) => t.id === taskId);
  if (task) {
    task.enabled = enabled;
    saveScheduledTasks();
    message.success(`定时任务已${enabled ? "启用" : "禁用"}`);
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `=== 定时任务 ${task.name} 已${enabled ? "启用" : "禁用"} ===`,
      type: "info",
    });
  }
};

// 注: addTaskSaveLog 已从 @/utils/batch 导入，调用时需传入 addLog

// Reset run type related fields
const resetRunType = () => {
  if (taskForm.runType === "daily") {
    taskForm.cronExpression = "";
  } else {
    taskForm.runTime = undefined;
  }
};

// Select all tokens
const selectAllTokens = () => {
  taskForm.selectedTokens = sortedTokens.value.map((token) => token.id);
};

// Deselect all tokens
const deselectAllTokens = () => {
  taskForm.selectedTokens = [];
};

// Select all tasks
const selectAllTasks = () => {
  taskForm.selectedTasks = availableTasks.map((task) => task.value);
};

// Deselect all tasks
const deselectAllTasks = () => {
  taskForm.selectedTasks = [];
};

// ======================
// Import/Export Config
// ======================

// Export all tokens and scheduled tasks configuration（统一走 buildSnapshot）
const exportConfig = async () => {
  try {
    const snap = await buildSnapshotWithIndexedDB("manual");
    // 与历史行为一致：清掉无效 token 引用
    const validTokenIds = new Set(snap.tokens.map((t) => t.id));
    snap.scheduledTasks = (snap.scheduledTasks || [])
      .map((task) => ({
        ...task,
        selectedTokens:
          task?.selectedTokens?.filter((id) => validTokenIds.has(id)) || [],
        legacyExcludedTokens:
          task?.legacyExcludedTokens?.filter((id) => validTokenIds.has(id)) ||
          [],
      }))
      .filter((task) => task.selectedTokens.length > 0);

    const blob = new Blob([JSON.stringify(snap, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `xyzw_config_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    message.success(
      `导出成功: ${snap.tokens.length} 个账号, ${snap.scheduledTasks.length} 个定时任务, ${snap.tokenBinaryData?.length || 0} 份BIN数据`,
    );
  } catch (error) {
    console.error("Export failed:", error);
    message.error("导出失败: " + error.message);
  }
};

// Import tokens and scheduled tasks configuration（统一走 applySnapshot，兼容 v1.1 / v1.2）
const importConfig = async ({ file }) => {
  try {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const importData = JSON.parse(e.target.result);
        if (!importData?.tokens && !importData?.scheduledTasks) {
          message.error("无效的配置文件格式");
          return;
        }
        const result = await applySnapshotWithIndexedDB(importData, {
          tokenStrategy: "merge",
        });
        // applySnapshot 走 localStorage.setItem，同标签页内 useLocalStorage 不会
        // 自动同步，这里手动把 in-memory ref 与 LS 对齐，避免必须刷新页面。
        try {
          gameTokens.value = JSON.parse(
            localStorage.getItem("gameTokens") || "[]",
          );
        } catch {
          /* ignore */
        }
        if (importData.batchSettings) {
          Object.assign(batchSettings, importData.batchSettings);
          batchSettings.saltBattle = { ...DEFAULT_SALT_BATTLE_SETTINGS, ...(batchSettings.saltBattle || {}) };
          saveBatchSettings();
        }
        if (Array.isArray(importData.scheduledTasks)) {
          const seen = new Set(scheduledTasks.value.map((t) => t.id));
          for (const t of importData.scheduledTasks) {
            if (t?.id && !seen.has(t.id)) {
              const sanitizedTask = sanitizeScheduledTaskForSnapshot(t);
              if (Array.isArray(sanitizedTask?.legacyExcludedTokens)) {
                const selectedTokenIds = Array.isArray(
                  sanitizedTask.selectedTokens,
                )
                  ? sanitizedTask.selectedTokens
                  : [];
                sanitizedTask.legacyExcludedTokens =
                  sanitizedTask.legacyExcludedTokens.filter((tokenId) =>
                    selectedTokenIds.includes(tokenId),
                  );
              }
              scheduledTasks.value.push(sanitizedTask);
              seen.add(t.id);
            }
          }
          saveScheduledTasks();
        }
        message.success(
          `导入成功: ${result.importedTokens} 个新账号, ${result.importedScheduledTasks} 个新定时任务, ${result.importedTokenBinaryData || 0} 份BIN数据`,
        );
      } catch (parseError) {
        console.error("Parse error:", parseError);
        message.error("解析配置文件失败");
      }
    };
    reader.readAsText(file.file);
  } catch (error) {
    console.error("Import failed:", error);
    message.error("导入失败: " + error.message);
  }
};

// ======================
// Scheduled Tasks Countdown
// ======================

// 注: parseCronField, calculateNextExecutionTime, formatTimeDifference 已从 @/utils/batch 导入

// Task countdowns ref
const taskCountdowns = ref({});
const nextExecutionTimes = ref({});

const validTokenIdSet = computed(() => new Set(tokens.value.map((t) => t.id)));

const invalidScheduledTokenCount = computed(() => {
  const invalidTokenIds = new Set();
  scheduledTasks.value.forEach((task) => {
    (task.selectedTokens || []).forEach((tokenId) => {
      if (!validTokenIdSet.value.has(tokenId)) {
        invalidTokenIds.add(tokenId);
      }
    });
  });
  return invalidTokenIds.size;
});

const filterExistingTokenIds = (tokenIds = []) => {
  return tokenIds.filter((tokenId) => validTokenIdSet.value.has(tokenId));
};

const cleanupInvalidDailySettings = () => {
  let removedCount = 0;
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (!key?.startsWith("daily-settings:")) continue;

    const tokenId = key.slice("daily-settings:".length);
    if (!validTokenIdSet.value.has(tokenId)) {
      localStorage.removeItem(key);
      removedCount++;
    }
  }
  return removedCount;
};

const cleanupInvalidBatchTokens = () => {
  const invalidTokenIds = new Set();
  let removedRefsCount = 0;
  let emptiedTaskCount = 0;

  scheduledTasks.value = scheduledTasks.value.map((task) => {
    const selectedTokens = Array.isArray(task.selectedTokens)
      ? task.selectedTokens
      : [];
    const cleanedSelectedTokens = selectedTokens.filter((tokenId) => {
      const isValid = validTokenIdSet.value.has(tokenId);
      if (!isValid) {
        invalidTokenIds.add(tokenId);
        removedRefsCount++;
      }
      return isValid;
    });
    const cleanedLegacyExcludedTokens = Array.isArray(
      task.legacyExcludedTokens,
    )
      ? task.legacyExcludedTokens.filter((tokenId) => {
          const isValid =
            validTokenIdSet.value.has(tokenId) &&
            cleanedSelectedTokens.includes(tokenId);
          if (!isValid) {
            invalidTokenIds.add(tokenId);
            removedRefsCount++;
          }
          return isValid;
        })
      : [];

    const nextTask = {
      ...task,
      selectedTokens: cleanedSelectedTokens,
      legacyExcludedTokens: cleanedLegacyExcludedTokens,
    };

    if (Array.isArray(task.connectedTokens)) {
      nextTask.connectedTokens = filterExistingTokenIds(task.connectedTokens);
    }

    if (selectedTokens.length > 0 && cleanedSelectedTokens.length === 0) {
      nextTask.enabled = false;
      emptiedTaskCount++;
    }

    return nextTask;
  });

  selectedTokens.value = filterExistingTokenIds(selectedTokens.value);
  selectedTokensForApply.value = filterExistingTokenIds(
    selectedTokensForApply.value,
  );
  taskForm.selectedTokens = filterExistingTokenIds(taskForm.selectedTokens);
  newGroupSelectedTokens.value = filterExistingTokenIds(
    newGroupSelectedTokens.value,
  );

  tokenStore.cleanupInvalidTokens();
  const removedSettingsCount = cleanupInvalidDailySettings();
  saveScheduledTasks();

  if (removedRefsCount === 0 && removedSettingsCount === 0) {
    message.info("没有需要清理的无效账号数据");
    return;
  }

  addLog({
    time: new Date().toLocaleTimeString(),
    message: `=== 已清理无效账号: 定时任务引用 ${removedRefsCount} 处，账号设置 ${removedSettingsCount} 条，涉及 ${invalidTokenIds.size} 个已删除账号${emptiedTaskCount ? `，${emptiedTaskCount} 个定时任务因无可用账号已禁用` : ""} ===`,
    type: "success",
  });
  message.success(
    `已清理 ${removedRefsCount} 处无效账号引用${emptiedTaskCount ? `，并禁用 ${emptiedTaskCount} 个空任务` : ""}`,
  );
};

// Update countdowns for all tasks
const updateCountdowns = () => {
  const now = Date.now();

  scheduledTasks.value.forEach((task) => {
    if (!task.enabled) {
      // Clear countdown for disabled tasks
      delete taskCountdowns.value[task.id];
      return;
    }

    if (
      !nextExecutionTimes.value[task.id] ||
      nextExecutionTimes.value[task.id] <= now
    ) {
      // Calculate next execution time if not set or passed
      nextExecutionTimes.value[task.id] = calculateNextExecutionTime(task);
    }

    if (nextExecutionTimes.value[task.id]) {
      const timeDiff = nextExecutionTimes.value[task.id] - now;
      taskCountdowns.value[task.id] = {
        remainingTime: Math.max(0, timeDiff),
        formatted: formatTimeDifference(Math.max(0, timeDiff)),
        isNearExecution: timeDiff < 5 * 60 * 1000, // Less than 5 minutes
      };
    }
  });
};

const getUpcomingScheduledTaskRuns = (limit = 2, fromTime = new Date()) => {
  const upcomingRuns = [];

  scheduledTasks.value
    .filter((task) => task.enabled)
    .forEach((task) => {
      let cursor = new Date(fromTime);

      for (let index = 0; index < limit; index++) {
        try {
          const startTime = calculateNextExecutionTime(task, cursor);
          if (!startTime) break;

          upcomingRuns.push({
            id: task.id,
            name: task.name,
            startTime,
          });

          cursor = new Date(startTime.getTime() + 60 * 1000);
        } catch (error) {
          console.warn(`计算定时任务 ${task.name} 后续启动时间失败:`, error);
          break;
        }
      }
    });

  return upcomingRuns
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
    .slice(0, limit);
};

// 计算最短倒计时任务
const shortestCountdownTask = computed(() => {
  if (scheduledTasks.value.length === 0) return null;

  let shortestTask = null;
  let shortestTime = Infinity;

  // 遍历所有任务，找到倒计时最短的任务
  scheduledTasks.value.forEach((task) => {
    if (!task.enabled) return;

    const countdown = taskCountdowns.value[task.id];
    if (countdown && countdown.remainingTime < shortestTime) {
      shortestTime = countdown.remainingTime;
      shortestTask = {
        task,
        countdown,
      };
    }
  });

  return shortestTask;
});

// Start countdown interval
let countdownInterval = null;

const startCountdown = () => {
  // Clear any existing interval
  if (countdownInterval) {
    clearInterval(countdownInterval);
  }

  // Update countdowns immediately
  updateCountdowns();

  // Update countdowns every second
  countdownInterval = setInterval(updateCountdowns, 1000);
};

// ======================
// Scheduled Tasks Scheduler
// ======================

// Initialize scheduled tasks from localStorage
loadScheduledTasks();

// Watch for changes to scheduledTasks for debugging
watch(
  scheduledTasks,
  (newVal) => {
    // Reset countdowns when tasks change
    nextExecutionTimes.value = {};
    taskCountdowns.value = {};
    updateCountdowns();
  },
  { deep: true },
);

// 修复TimePicker的"Invalid time value"错误：确保runTime的初始值不是null
watch(
  () => showTaskModal.value,
  (isVisible) => {
    if (isVisible && !taskForm.runTime) {
      // 当模态框显示且runTime为null时，将其设置为undefined
      taskForm.runTime = undefined;
    }
  },
);

// Task scheduler variables - moved to component level scope
const intervalId = ref(null);
let lastTaskExecution = null;
let healthCheckInterval = null;
const pageLoadTime = Date.now();

// Health check for the scheduler
const healthCheck = () => {
  // If interval is not running, restart it
  if (!intervalId.value) {
    console.error(
      `[${new Date().toISOString()}] Task scheduler interval is not running, restarting...`,
    );
    startScheduler();
  }

  // Add a safety mechanism to prevent isRunning from being stuck
  if (isRunning.value) {
    const now = Date.now();
    const tenMinutesAgo = now - 10 * 60 * 1000; // 10 minutes ago
    if (lastTaskExecution && lastTaskExecution < tenMinutesAgo) {
      console.error(
        `[${new Date().toISOString()}] isRunning has been true for more than 10 minutes, resetting to false`,
      );
      isRunning.value = false;
      addLog({
        time: new Date().toLocaleTimeString(),
        message: "=== 检测到任务执行超时，已重置isRunning状态 ===",
        type: "warning",
      });
    }
  }

  // 自动刷新调度已迁移至 10s scheduler（保证 cron 分钟级精度）

  // 仅在漏执行自动补做开启时检测漏执行的定时任务
  if (batchSettings.enableMissedTaskReExecution) {
    checkMissedExecutions();
  }
};

// 上一次记录"任务运行中跳过刷新"日志的分钟 key，用于节流
let _lastRefreshSkipLogMinute = "";

// 在 10s scheduler tick 中调用：评估并执行自动刷新
const evaluateAndApplyRefresh = () => {
  if (!batchSettings.enableRefresh) return;
  try {
    const now = new Date();
    const result = evaluateRefresh(batchSettings, {
      now,
      pageLoadTime,
      isTaskRunning: isRunning.value,
    });
    if (result.shouldRefresh) {
      addLog({
        time: now.toLocaleTimeString(),
        message: `=== 触发自动刷新页面 (${result.reason}) ===`,
        type: "info",
      });
      console.log(
        `[${now.toISOString()}] Refreshing page (reason: ${result.reason})`,
      );
      window.location.reload();
    } else if (result.reason === "task-running") {
      // 同一分钟内只记录一次，避免日志刷屏
      const mk = `${now.getHours()}:${now.getMinutes()}`;
      if (_lastRefreshSkipLogMinute !== mk) {
        _lastRefreshSkipLogMinute = mk;
        addLog({
          time: now.toLocaleTimeString(),
          message: "=== 自动刷新触发命中，但任务运行中，已跳过本次 ===",
          type: "warning",
        });
      }
    }
  } catch (error) {
    console.error("evaluateAndApplyRefresh error:", error);
  }
};

// Start the scheduler
const startScheduler = () => {
  // Clear any existing interval first
  if (intervalId.value) {
    clearInterval(intervalId.value);
  }

  // Check every 10 seconds instead of 60 seconds for more timely task execution
  intervalId.value = setInterval(() => {
    try {
      const now = new Date();
      const currentTime = now.toLocaleTimeString("zh-CN", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      // Don't skip all tasks if isRunning is true, just skip individual task execution if already running
      const tasksToRun = scheduledTasks.value.filter((task) => task.enabled);

      if (tasksToRun.length === 0) {
        return;
      }

      tasksToRun.forEach((task) => {
        let shouldRun = false;
        let reason = "";

        if (task.runType === "daily") {
          // Check if current time matches the scheduled time
          const taskTime = task.runTime;
          const nowTime = now.toLocaleTimeString("zh-CN", {
            hour12: false,
            hour: "2-digit",
            minute: "2-digit",
          });
          shouldRun = nowTime === taskTime;
          reason = `currentTime=${nowTime}, taskTime=${taskTime}, match=${shouldRun}`;

          if (shouldRun) {
            // Deduplication: same pattern as cron tasks
            const taskExecutionKey = `${task.id}_${now.getDate()}_${now.getHours()}_${now.getMinutes()}`;
            const lastExecutionKey = localStorage.getItem(
              `lastTaskExecution_${task.id}`,
            );

            if (lastExecutionKey !== taskExecutionKey) {
              localStorage.setItem(
                `lastTaskExecution_${task.id}`,
                taskExecutionKey,
              );
              lastTaskExecution = Date.now();
              executeScheduledTask(task);
            }
          }
        } else if (task.runType === "cron") {
          // Improved cron expression parsing using shared utility
          try {
            shouldRun = matchesCronExpression(task.cronExpression, now);
          } catch (error) {
            console.error(
              `[${new Date().toISOString()}] Error parsing cron expression ${task.cronExpression}:`,
              error,
            );
            addLog({
              time: currentTime,
              message: `=== 解析定时任务 ${task.name} 的Cron表达式失败: ${error.message} ===`,
              type: "error",
            });
            return;
          }
        }

        if (shouldRun) {
          // Check if the task was already executed in the last minute to avoid duplicate execution
          const taskExecutionKey = `${task.id}_${now.getDate()}_${now.getHours()}_${now.getMinutes()}`;
          const lastExecutionKey = localStorage.getItem(
            `lastTaskExecution_${task.id}`,
          );

          if (lastExecutionKey !== taskExecutionKey) {
            // Update last execution time
            localStorage.setItem(
              `lastTaskExecution_${task.id}`,
              taskExecutionKey,
            );

            // Execute the task
            lastTaskExecution = Date.now();
            executeScheduledTask(task);
          } else {
            // Only log once per minute to avoid spamming logs
            // But since we check every 10s, this might log multiple times if we don't track logged state
            // For now, we can skip logging "already executed" to keep logs clean
          }
        }
      });

      // 自动刷新评估（与任务调度共用 10s tick，保证 cron 分钟级精度）
      evaluateAndApplyRefresh();
    } catch (error) {
      console.error(
        `[${new Date().toISOString()}] Error in task scheduler:`,
        error,
      );
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `=== 定时任务调度服务发生错误: ${error.message} ===`,
        type: "error",
      });
    }
  }, 10000); // Check every 10 seconds
};

// Token刷新等待处理函数
const handleTokenRefreshWaiting = (data) => {
  addLog({
    time: new Date().toLocaleTimeString(),
    message: `Token刷新限流等待中，预计等待 ${data.waitSeconds} 秒（队列: ${data.queueSize}）`,
    type: "warning",
  });
};

// Debug: Log initial state when component mounts
onMounted(() => {
  document.addEventListener("visibilitychange", handleVisibilityLogScroll);
  // 加载执行历史
  loadTaskExecutionHistory();
  // 清理过期的漏执行记录
  cleanupStaleMissedKeys();
  // Start the task scheduler after all functions are initialized
  scheduleTaskExecution();
  // Start countdown timer
  startCountdown();
  loadTaskTemplates();
});

// Cleanup countdown interval on unmount
onBeforeUnmount(() => {
  document.removeEventListener("visibilitychange", handleVisibilityLogScroll);

  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }

  // 移除Token刷新等待事件监听
  $emit.off("token:refresh:waiting", handleTokenRefreshWaiting);

  // Cleanup task scheduler intervals
  if (intervalId.value) {
    clearInterval(intervalId.value);
    intervalId.value = null;
    addLog({
      time: new Date().toLocaleTimeString(),
      message: "=== 定时任务调度服务已停止 ===",
      type: "info",
    });
  }

  if (healthCheckInterval) {
    clearInterval(healthCheckInterval);
    healthCheckInterval = null;
  }
});

// Task scheduler - ensure it runs properly
const scheduleTaskExecution = () => {
  // Log the start of the scheduler
  addLog({
    time: new Date().toLocaleTimeString(),
    message: "=== 定时任务调度服务已启动 ===",
    type: "info",
  });

  // Start the scheduler
  startScheduler();

  // Health check every 5 minutes instead of 1 hour for more frequent safety checks
  if (healthCheckInterval) {
    clearInterval(healthCheckInterval);
  }
  healthCheckInterval = setInterval(healthCheck, 5 * 60 * 1000);

  // Initial health check
  healthCheck();
};

// Verify task dependencies - 只验证基础依赖，WebSocket连接由具体任务函数处理
const verifyTaskDependencies = async (task) => {
  addLog({
    time: new Date().toLocaleTimeString(),
    message: `=== 开始验证定时任务 ${task.name} 的依赖 ===`,
    type: "info",
  });

  // Verify localStorage is available
  try {
    localStorage.setItem("test", "test");
    localStorage.removeItem("test");
    addLog({
      time: new Date().toLocaleTimeString(),
      message: "✅ localStorage可用",
      type: "info",
    });
  } catch (error) {
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `❌ localStorage不可用: ${error.message}`,
      type: "error",
    });
    throw new Error(`localStorage不可用：${error.message}`);
  }

  // Verify token store is available
  if (!tokenStore || !tokenStore.gameTokens) {
    addLog({
      time: new Date().toLocaleTimeString(),
      message: "❌ Token存储不可用",
      type: "error",
    });
    throw new Error("Token存储不可用");
  }

  // Verify task functions exist
  for (const taskName of task.selectedTasks) {
    if (integratedDailyTaskNames.includes(taskName)) continue;

    const taskFunction = getScheduledTaskFunction(taskName);
    if (typeof taskFunction !== "function") {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `❌ 任务函数不存在: ${taskName}`,
        type: "error",
      });
      throw new Error(`任务函数不存在：${taskName}`);
    }
  }

  // 直接使用所有选中的token，WebSocket连接由具体任务函数内部管理
  // ensureConnection函数会自动处理并行连接和连接池管理
  const connectedTokens = normalizeTokenIdsByBatchOrder(
    task.selectedTokens,
  ).map((tokenId) => {
    const tokenName =
      tokenStore.gameTokens.find((t) => t.id === tokenId)?.name || tokenId;
    return { id: tokenId, name: tokenName };
  });

  // Log connection status
  addLog({
    time: new Date().toLocaleTimeString(),
    message: `✅ 将使用 ${connectedTokens.length} 个账号执行任务`,
    type: "info",
  });

  // Store connected tokens for execution
  task.connectedTokens = connectedTokens.map((t) => t.id);

  addLog({
    time: new Date().toLocaleTimeString(),
    message: `=== 定时任务 ${task.name} 的依赖验证通过，将执行 ${connectedTokens.length} 个账号 ===`,
    type: "success",
  });
  return true;
};

// Execute a scheduled task with dependency verification
const executeScheduledTask = async (task) => {
  if (scheduledTaskExecutionActive || isRunning.value) {
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `=== 跳过${task.manual ? "手动组合任务" : "定时任务"} ${task.name}：已有任务正在执行 ===`,
      type: "warning",
    });
    return;
  }

  scheduledTaskExecutionActive = true;
  isRunning.value = true;
  const scheduledTaskStartTime = new Date();
  const executionKind = task.manual ? "手动组合任务" : "定时任务";
  let previousSelectedTokens = null;

  // 立即写入 lastStartedAt，让 checkMissedExecutions 知道本周期已开始执行
  // 这样长任务（>15min 容忍窗口）不会被误判为漏执行而重复触发
  if (!task.manual) taskExecutionHistory.value[task.id] = {
    ...taskExecutionHistory.value[task.id],
    lastStartedAt: scheduledTaskStartTime.toISOString(),
  };
  saveTaskExecutionHistory();

  addLog({
    time: new Date().toLocaleTimeString(),
    message: `=== 开始执行${executionKind}: ${task.name} ===`,
    type: "info",
  });

  try {
    // Verify dependencies before executing task
    const dependenciesValid = await verifyTaskDependencies(task);
    if (!dependenciesValid) {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `=== 定时任务 ${task.name} 依赖验证失败，取消执行 ===`,
        type: "error",
      });
      throw new Error("定时任务依赖验证失败");
    }

    // Filter out tokens that don't exist in current tokens.value
    const availableTokens = normalizeTokenIdsByBatchOrder(
      task.connectedTokens || task.selectedTokens,
    ).filter((tokenId) => {
      return tokens.value.some((t) => t.id === tokenId);
    });

    const missingTokens = (task.connectedTokens || task.selectedTokens).filter(
      (tokenId) => {
        return !tokens.value.some((t) => t.id === tokenId);
      },
    );

    if (missingTokens.length > 0) {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `⚠️  跳过不存在的Token: ${missingTokens.join(", ")}`,
        type: "warning",
      });
    }

    if (availableTokens.length === 0) {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `=== 定时任务 ${task.name} 没有可用的Token，取消执行 ===`,
        type: "error",
      });
      throw new Error("没有可用账号，所选账号可能已被删除");
    }

    // 保存界面当前选择，定时任务按账号执行结束后恢复。
    previousSelectedTokens = [...selectedTokens.value];

    // Always use the latest selectedTokens from the task that exist in current tokens.value
    selectedTokens.value = [...availableTokens];

    availableTokens.forEach(tokenId => { tokenStatus.value[tokenId] = "waiting"; tokenTaskWarnings.value[tokenId] = []; tokenTaskReasons.value[tokenId] = []; });

    const selectedTaskNames = task.selectedTasks.filter((taskName) => {
      if (integratedDailyTaskNames.includes(taskName)) return false;
      if (
        task.selectedTasks.includes("batchmengjing") &&
        taskName === "batchBuyDreamItems"
      ) {
        return false;
      }
      return true;
    });

    if (selectedTaskNames.length !== task.selectedTasks.length) {
      if (
        task.selectedTasks.some((taskName) =>
          integratedDailyTaskNames.includes(taskName),
        )
      ) {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: "五次领取挂机已整合进日常任务，本次定时任务跳过单独项",
          type: "info",
        });
      }

      if (
        task.selectedTasks.includes("batchmengjing") &&
        task.selectedTasks.includes("batchBuyDreamItems")
      ) {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: "一键购买梦境商品已整合进一键梦境，本次定时任务跳过单独购买项",
          type: "info",
        });
      }
    }

    const legacyExcludedTokens = normalizeTokenIdsByBatchOrder(
      Array.isArray(task.legacyExcludedTokens) ? task.legacyExcludedTokens : [],
    ).filter((tokenId) => availableTokens.includes(tokenId));
    const hasLegacyTasksToRun = selectedTaskNames.some((taskName) =>
      isLegacyTaskName(taskName),
    );
    const onlyLegacyTasks =
      selectedTaskNames.length > 0 &&
      selectedTaskNames.every((taskName) => isLegacyTaskName(taskName));

    if (hasLegacyTasksToRun && legacyExcludedTokens.length > 0) {
      const skippedNames = legacyExcludedTokens.map((tokenId) => {
        const token = tokens.value.find((t) => t.id === tokenId);
        return token?.name || tokenId;
      });
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `功法任务跳过 ${legacyExcludedTokens.length} 个账号: ${skippedNames.join(", ")}`,
        type: "info",
      });

      if (onlyLegacyTasks) {
        legacyExcludedTokens.forEach((tokenId) => {
          tokenStatus.value[tokenId] = "skipped";
        });
      }
    }

    const taskLabel = (taskName) =>
      availableTasks.find((t) => t.value === taskName)?.label || taskName;
    const aggregatedMainLevelResults = [];
    const aggregatedSaltMasterResults = [];
    const aggregatedFeudatoryResults = [];

    const shouldSkipTaskForActivity = (taskName) => {
      if (
        ["batchmengjing", "batchBuyDreamItems"].includes(taskName) &&
        !ismengjingActivityOpen.value
      ) {
        return "不在梦境开放时间";
      }
      if (
        ["batchTopUpArena", "batcharenafight"].includes(taskName) &&
        !isarenaActivityOpen.value
      ) {
        return "不在竞技场开放时间";
      }
      if (
        [
          "batchWeirdTower",
          "climbWeirdTower",
          "batchUseItems",
          "batchMergeItems",
          "batchClaimFreeEnergy",
        ].includes(taskName) &&
        !isWeirdTowerActivityOpen.value
      ) {
        return "不在怪异塔开放时间";
      }
      return "";
    };

    const executeTaskForToken = async (taskName, tokenId) => {
      const activitySkipReason = shouldSkipTaskForActivity(taskName);
      if (activitySkipReason) {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `跳过任务: ${taskLabel(taskName)} (${activitySkipReason})`,
          type: "warning",
        });
        tokenStatus.value[tokenId] = "skipped";
        return;
      }

      const taskFunction = getScheduledTaskFunction(taskName);
      if (typeof taskFunction !== "function") {
        throw new Error(`任务函数不存在: ${taskName}`);
      }

      addLog({
        time: new Date().toLocaleTimeString(),
        message: `执行任务: ${taskLabel(taskName)}`,
        type: "info",
      });

      if (taskName === "batchAutoFeudatory") {
        // 定时按账号执行会临时只选中一人，保护范围仍取本轮完整账号清单。
        return taskFunction({ deferPush: true, protectedTokenIds: availableTokens });
      }
      if (["batchPushMainLevelInfo", "batchCheckSaltMasters", "batchAutoFeudatory"].includes(taskName)) {
        // 按账号执行阶段只采集结果，等所有账号完成后由调度器统一推送一份报告。
        return taskFunction({ deferPush: true });
      }

      if (isLegacyTaskName(taskName)) {
        if (legacyExcludedTokens.includes(tokenId)) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `跳过任务: ${taskLabel(taskName)} (该账号已排除功法任务)`,
            type: "info",
          });
          tokenStatus.value[tokenId] = "skipped";
          return;
        }

        await taskFunction({
          tokenIds: [tokenId],
          isScheduledTask: true,
        });
        return;
      }

      // 这些任务在定时模式下使用批量设置，但 selectedTokens 已被限定为当前账号。
      if (
        [
          "batchOpenBox",
          "batchOpenBoxByPoints",
          "batchFish",
          "batchRecruit",
        ].includes(taskName)
      ) {
        await taskFunction(true);
      } else if (
        [
          "batchSmartBoxWeekly",
          "batchSmartRecruitWeekly",
          "batchSmartBlackMarketWeekly",
          "batchGoldenCheer",
        ].includes(taskName)
      ) {
        await taskFunction(task.taskConfig?.[taskName] || {});
      } else {
        await taskFunction();
      }
    };

    // 按账号执行：当前账号完成所有选中任务后才切换到下一个账号。
    const runScheduledAccount = async (tokenId) => {
      if (shouldStop.value) return;

      const token = tokens.value.find((t) => t.id === tokenId);
      const tokenName = token?.name || tokenId;
      const hasRunnableTask = selectedTaskNames.some(
        (taskName) =>
          !isLegacyTaskName(taskName) ||
          !legacyExcludedTokens.includes(tokenId),
      );

      if (!hasRunnableTask) return;

      selectedTokens.value = [tokenId];
      currentRunningTokenId.value = tokenId;
      tokenStatus.value[tokenId] = "running";
      beginScheduledTokenSession(tokenId);

      const accountTaskStatuses = [];
      const accountReasons = [];
      const accountWarnings = [];
      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始执行账号: ${tokenName}（共 ${selectedTaskNames.length} 个任务）===`,
          type: "info",
        });

        await ensureConnection(tokenId, 2, null, { readOnly: selectedTaskNames.every(name => name === "batchCheckSaltMasters") });

        for (const taskName of selectedTaskNames) {
          if (shouldStop.value) break;

          try {
            tokenStatus.value[tokenId] = "running";
            tokenTaskReasons.value[tokenId] = [];
            tokenTaskWarnings.value[tokenId] = [];
            const taskResult = await executeTaskForToken(taskName, tokenId);
            // Legacy tasks may resolve without writing a row status; daily tasks must
            // explicitly report their server-verified result.
            const status = tokenStatus.value[tokenId];
            accountReasons.push(...(tokenTaskReasons.value[tokenId] || []));
            accountWarnings.push(...(tokenTaskWarnings.value[tokenId] || []));
            if (["failed", "pending", "stopped"].includes(status) && !(tokenTaskReasons.value[tokenId] || []).length)
              accountReasons.push(`${taskLabel(taskName)}：${status === "stopped" ? "已停止" : status === "pending" ? "未取得明确完成结果" : "任务执行失败，请查看对应日志"}`);
            accountTaskStatuses.push(status === "running" && taskName !== "startBatch" ? "completed" : normalizeTaskResultStatus(status));
            if (
              taskName === "batchPushMainLevelInfo" &&
              Array.isArray(taskResult)
            ) {
              aggregatedMainLevelResults.push(...taskResult);
            }
            if (taskName === "batchAutoFeudatory" && Array.isArray(taskResult)) aggregatedFeudatoryResults.push(...taskResult);
            if (taskName === "batchCheckSaltMasters" && Array.isArray(taskResult)) {
              aggregatedSaltMasterResults.push(...taskResult);
            }
          } catch (error) {
            accountReasons.push(...(error.dailyReasons || [`${taskLabel(taskName)}：${error.message}`]));
            accountTaskStatuses.push(getTaskErrorStatus(error, shouldStop.value));
            tokenStatus.value[tokenId] = getTaskErrorStatus(error, shouldStop.value);
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} 任务 ${taskLabel(taskName)}${tokenStatus.value[tokenId] === "stopped" ? "已停止" : "失败"}: ${error.message}`,
              type: tokenStatus.value[tokenId] === "stopped" ? "info" : "error",
            });
          }
        }

        const accountStatus = summarizeScheduledAccount(accountTaskStatuses, shouldStop.value);
        tokenStatus.value[tokenId] = accountStatus;
        tokenTaskReasons.value[tokenId] = [...new Set(accountReasons)];
        tokenTaskWarnings.value[tokenId] = [...new Set(accountWarnings)];
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${tokenName} 全部选中任务执行${accountStatus === "completed" ? "完成" : accountStatus === "pending" ? "结束（仍有未完成任务或奖励未领）" : accountStatus === "stopped" ? "已停止" : "结束（存在失败或跳过）"} ===`,
          type: accountStatus === "completed" ? "success" : "warning",
        });
      } catch (error) {
        (tokenTaskReasons.value[tokenId] ||= []).push(`账号连接或执行异常：${error.message}`);
        tokenStatus.value[tokenId] = getTaskErrorStatus(error, shouldStop.value);
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 账号任务${tokenStatus.value[tokenId] === "stopped" ? "已停止" : "执行失败"}: ${error.message}`,
          type: tokenStatus.value[tokenId] === "stopped" ? "info" : "error",
        });
      } finally {
        endScheduledTokenSession(tokenId, tokenName);
      }
    };
    for (const tokenId of availableTokens) {
      if (shouldStop.value) break;
      await runScheduledAccount(tokenId);
    }
    const retryRounds = getScheduledTaskRetryRounds(task);
    const retryKey = retryStateKey(task);
    let retryState = readRetryState(retryKey) || { accounts: {} };
    // A recovered run continues the rounds of the interrupted run.
    for (const tokenId of availableTokens) {
      if (!getUsedRounds(retryState, tokenId)) continue;
      const status = tokenStatus.value[tokenId];
      if (status !== "failed" && status !== "completed") continue;
      retryState = recordAccountAttempt(retryState, tokenId, status);
    }
    writeRetryState(retryKey, retryState);
    const failedBefore = getBatchRetryTokenIds(availableTokens, tokenStatus.value, shouldStop.value);
    // The rounds that the failed accounts have used are not repeated.
    const usedRounds = failedBefore.length
      ? Math.max(...failedBefore.map((tokenId) => getUsedRounds(retryState, tokenId)))
      : 0;
    if (failedBefore.length) {
      const failedShare = availableTokens.length
        ? Math.round((failedBefore.length * 100) / availableTokens.length)
        : 0;
      addLog({ time: new Date().toLocaleTimeString(), message: `失败账号 ${failedBefore.length}/${availableTokens.length}（${failedShare}%），按配置补跑第${usedRounds + 1}/${retryRounds}轮`, type: "info" });
    }
    for (let retryRound = usedRounds + 1; retryRound <= retryRounds && !shouldStop.value; retryRound++) {
    const retryIds = getBatchRetryTokenIds(availableTokens, tokenStatus.value, shouldStop.value);
    for (const tokenId of retryIds) {
      if (shouldStop.value) break;
      if (!availableTokens.includes(tokenId)) continue;
      // Replace collected query rows as well as statuses with the second run's results.
      for (const rows of [aggregatedMainLevelResults, aggregatedSaltMasterResults]) {
        for (let i = rows.length - 1; i >= 0; i--) if (rows[i].tokenId === tokenId) rows.splice(i, 1);
      }
      tokenTaskReasons.value[tokenId] = [];
      tokenTaskWarnings.value[tokenId] = [];
      addLog({ time: new Date().toLocaleTimeString(), message: `${tokens.value.find(t => t.id === tokenId)?.name || tokenId}：失败账号第${retryRound}/${retryRounds}轮补跑所选任务`, type: "info" });
      await runScheduledAccount(tokenId);
      retryState = recordAccountAttempt(retryState, tokenId, tokenStatus.value[tokenId]);
      writeRetryState(retryKey, retryState);
    }

    }

    if (aggregatedFeudatoryResults.length) {
      try { await finishFeudatoryBatch(aggregatedFeudatoryResults); }
      catch (error) { addLog({ time: new Date().toLocaleTimeString(), message: `咸臣报表推送失败：${error.message}`, type: "error" }); }
    }

    if (aggregatedSaltMasterResults.length > 0) {
      try {
        await pushSaltMasterInfo(aggregatedSaltMasterResults);
      } catch (error) {
        addLog({ time: new Date().toLocaleTimeString(), message: `咸主账号清单推送失败: ${error.message}`, type: "error" });
      }
    }

    if (aggregatedMainLevelResults.length > 0) {
      aggregatedMainLevelResults.sort(
        (a, b) =>
          availableTokens.indexOf(a.tokenId) - availableTokens.indexOf(b.tokenId),
      );

      try {
        await pushMainLevelInfo(
          aggregatedMainLevelResults,
          scheduledTaskStartTime,
        );
      } catch (error) {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `主线关卡信息统一推送失败: ${error.message || "未知错误"}`,
          type: "error",
        });
        message.error(`主线关卡信息统一推送失败: ${error.message || "未知错误"}`);
      }
    }

    selectedTokens.value = [...previousSelectedTokens];

    for (const tokenId of availableTokens) {
      if (["waiting", "running"].includes(tokenStatus.value[tokenId])) {
        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "pending";
        (tokenTaskReasons.value[tokenId] ||= []).push(shouldStop.value ? "用户停止，尚未执行完毕" : "本轮未取得明确执行结果");
      }
    }
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `=== ${executionKind}执行结束: ${task.name} ===`,
      type: availableTokens.every(id => tokenStatus.value[id] === "completed") ? "success" : "warning",
    });

    // 发送定时任务完成推送通知
    const scheduledTokenResults = availableTokens.map((tokenId) => {
      const token = tokens.value.find((t) => t.id === tokenId);
      return { name: token?.name || tokenId, status: normalizeTaskResultStatus(tokenStatus.value[tokenId]), warnings: tokenTaskWarnings.value[tokenId] || [], reasons: tokenTaskReasons.value[tokenId] || [], error: (tokenTaskReasons.value[tokenId] || []).join("；") };
    });
    scheduledTokenResults.push(...missingTokens.map(id => ({ name: id, status: "failed", reasons: ["账号不存在，未执行任务"] })));
    const upcomingScheduledTasks = getUpcomingScheduledTaskRuns(2);
    const { title, content } = formatScheduledTaskNotification(
      task.name,
      scheduledTokenResults,
      scheduledTaskStartTime,
      upcomingScheduledTasks,
    );
    if (!task.manual) await sendNotifications(title, content, {
      skipWxPusher: !selectedTaskNames.includes("startBatch") && selectedTaskNames.some(name => ["batchPushMainLevelInfo", "batchCheckSaltMasters"].includes(name)),
    });

    // 记录执行成功，用于漏执行检测
    if (!task.manual) recordTaskExecution(task.id);
  } catch (error) {
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `=== ${executionKind}执行失败: ${error.message} ===`,
      type: "error",
    });
    console.error(
      `[${new Date().toISOString()}] Error executing scheduled task ${task.name}:`,
      error,
    );

    // 发送定时任务失败推送通知
    const failedTitle = `❌ 定时任务失败: ${task.name}`;
    const failedContent = `## ❌ 定时任务执行失败\n\n**任务名称**: ${task.name}\n\n**失败原因**: ${error.message}\n\n**时间**: ${new Date().toLocaleTimeString()}`;
    if (!task.manual) await sendNotifications(failedTitle, failedContent);
  } finally {
    if (scheduledTokenSession.active) {
      const tokenId = scheduledTokenSession.tokenId;
      const token = tokens.value.find((item) => item.id === tokenId);
      endScheduledTokenSession(tokenId, token?.name || tokenId);
    }
    if (previousSelectedTokens) {
      selectedTokens.value = [...previousSelectedTokens];
    }
    scheduledTaskExecutionActive = false;
    isRunning.value = false;
    currentRunningTokenId.value = null;
  }
};

// 注: boxTypeOptions, fishTypeOptions 已从 @/utils/batch 导入

const openHelperModal = (type) => {
  helperType.value = type;
  showHelperModal.value = true;
};

const openSmartBoxWeeklyModal = () => {
  smartBoxWeeklySettings.rewardChoice = batchSettings.weeklyRewardChoices.box;
  showSmartBoxWeeklyModal.value = true;
};

// 批量功法残卷赠送相关方法
const clearRecipientError = () => {
  recipientIdError.value = "";
};

const validateRecipientId = (value) => {
  if (!value || value === "") {
    return true; // 允许为空，由按钮禁用控制
  }
  if (!Number.isInteger(Number(value)) || Number(value) <= 0) {
    recipientIdError.value = "请输入有效的数字ID";
    return false;
  }
  return true;
};

// 头像处理方法
const handleAvatarLoad = () => {
  isAvatarLoading.value = false;
  avatarLoadError.value = false;
};

const handleAvatarError = () => {
  isAvatarLoading.value = false;
  avatarLoadError.value = true;
};

const resetAvatarState = () => {
  isAvatarLoading.value = true;
  avatarLoadError.value = false;
};

const queryRecipientInfo = async () => {
  // 1. 输入验证
  if (!recipientIdInput.value || recipientIdInput.value === "") {
    recipientIdError.value = "请输入接收者ID";
    return;
  }

  const recipientId = Number(recipientIdInput.value);
  if (!Number.isInteger(recipientId) || recipientId <= 0) {
    recipientIdError.value = "请输入有效的数字ID";
    return;
  }

  // 2. 检查选中账号
  if (selectedTokens.value.length === 0) {
    recipientIdError.value = "请先选择要操作的角色";
    return;
  }

  // 3. 初始化状态
  isQueryingRecipient.value = true;
  recipientIdError.value = "";
  recipientInfo.value = null;
  // 重置头像状态
  resetAvatarState();

  const firstTokenId = selectedTokens.value[0];
  const token = tokens.value.find((t) => t.id === firstTokenId);

  // 记录开始查询
  addLog({
    time: new Date().toLocaleTimeString(),
    message: `=== 开始查询接收者信息: 使用账号 ${token.name} (ID: ${firstTokenId}) ===`,
    type: "info",
  });

  try {
    // 确保WebSocket连接
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `正在建立WebSocket连接...`,
      type: "info",
    });

    // 使用现有的ensureConnection函数，它已经包含了重连机制
    await ensureConnection(firstTokenId);

    addLog({
      time: new Date().toLocaleTimeString(),
      message: `WebSocket连接成功`,
      type: "success",
    });

    // 发送查询命令
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `正在发送查询命令，接收者ID: ${recipientId}`,
      type: "info",
    });

    // 延长超时时间到10秒，确保有足够时间处理
    const resp = await tokenStore.sendMessageWithPromise(
      firstTokenId,
      "rank_getroleinfo",
      {
        bottleType: 0,
        includeBottleTeam: false,
        isSearch: false,
        roleId: recipientId,
      },
      10000,
    );

    addLog({
      time: new Date().toLocaleTimeString(),
      message: `查询命令发送成功，正在处理响应...`,
      type: "info",
    });

    // 处理查询结果
    console.log("rank_getroleinfo 响应结果:", resp);

    // 兼容不同的响应结构
    const roleData = resp?.role || resp?.roleInfo;

    if (roleData) {
      // 构建完整的角色信息，移除等级和VIP字段
      recipientInfo.value = {
        roleId: roleData.roleId || roleData.role?.roleId,
        name: roleData.name || roleData.role?.name,
        // 添加头像URL
        avatarUrl:
          resp?.roleInfo?.headImg ||
          roleData?.headImg ||
          roleData?.role?.headImg ||
          "",
        // 战力转换为亿为单位
        power: (function (p) {
          const billion = 100000000;
          return (p / billion).toFixed(2);
        })(roleData.power || roleData.role?.power || 0),
        powerUnit: "亿",
        // 扩展更多角色信息
        serverName: roleData.serverName || roleData.role?.serverName || "",
        legionName: resp?.legionInfo?.name || "",
        legionId: resp?.legionInfo?.id || 0,
      };

      // 格式化角色名，处理特殊字符
      const displayName = recipientInfo.value.name || "未知角色";

      addLog({
        time: new Date().toLocaleTimeString(),
        message: `=== 查询成功: 找到角色 ${displayName} (ID: ${recipientInfo.value.roleId})，战力: ${recipientInfo.value.power}${recipientInfo.value.powerUnit} ===`,
        type: "success",
      });

      message.success("查询成功");
    } else {
      const errorMsg = "未找到该角色信息";
      recipientIdError.value = errorMsg;

      addLog({
        time: new Date().toLocaleTimeString(),
        message: `=== 查询失败: ${errorMsg} ===`,
        type: "error",
      });

      message.error(errorMsg);
    }
  } catch (error) {
    // 详细的错误处理
    console.error("查询接收者信息失败:", error);

    let errorMsg = "查询失败";
    let logType = "error";

    // 根据错误类型提供更友好的错误信息
    if (error.message.includes("连接失败")) {
      errorMsg = "WebSocket连接失败，请检查网络或账号状态";
    } else if (
      error.message.includes("timeout") ||
      error.message.includes("超时")
    ) {
      errorMsg = "查询超时，请稍后重试";
      logType = "warning";
    } else if (error.message.includes("200160")) {
      errorMsg = "功法系统未开启";
    } else {
      errorMsg = `查询失败: ${error.message}`;
    }

    recipientIdError.value = errorMsg;

    // 记录错误日志
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `=== ${errorMsg} ===`,
      type: logType,
    });

    // 显示用户友好的错误提示
    message.error(errorMsg);
  } finally {
    isQueryingRecipient.value = false;

    // 记录查询完成
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `=== 查询操作完成 ===`,
      type: "info",
    });
  }
};

const confirmLegacyGift = async () => {
  if (!recipientIdInput.value || !recipientInfo.value) {
    message.error("请先查询并确认接收者信息");
    return;
  }

  if (!securityPassword.value) {
    message.error("请输入安全密码");
    return;
  }

  // 调用增强版批量赠送功能
  await batchLegacyGiftSendEnhanced();

  // 关闭模态框
  showLegacyGiftModal.value = false;
  // 清空安全密码
  securityPassword.value = "";
};

const executeHelper = () => {
  if (helperType.value !== "pointsBox") {
    if (helperSettings.count % 10 !== 0 || helperSettings.count < 10) {
      message.warning("消耗数量必须是10的整数倍，最小为10");
      return;
    }
  }
  showHelperModal.value = false;
  if (helperType.value === "box") {
    batchOpenBox();
  } else if (helperType.value === "fish") {
    batchFish();
  } else if (helperType.value === "recruit") {
    batchRecruit();
  } else if (helperType.value === "pointsBox") {
    batchOpenBoxByPoints();
  }
};

const executeSmartBoxWeekly = () => {
  if (smartBoxWeeklySettings.smartBoxTypes.length === 0) {
    message.warning("至少选择一种宝箱类型");
    return;
  }

  showSmartBoxWeeklyModal.value = false;
  batchSmartBoxWeekly({
    smartBoxTypes: [...smartBoxWeeklySettings.smartBoxTypes],
    smartBoxGroupCount: smartBoxWeeklySettings.smartBoxGroupCount,
    rewardChoice: smartBoxWeeklySettings.rewardChoice,
  });
};

const showWeeklyTaskModal = ref(false);
const weeklyTaskType = ref("recruit");
const weeklyTaskSettings = reactive({ roundCount: 1, rewardChoice: 1, purchases: {} });
const openWeeklyTaskModal = (type) => {
  weeklyTaskType.value = type;
  weeklyTaskSettings.rewardChoice = batchSettings.weeklyRewardChoices[type];
  weeklyTaskSettings.purchases = { ...batchSettings.jianghuBlackMarketPurchases };
  showWeeklyTaskModal.value = true;
};
const executeWeeklyTask = () => {
  showWeeklyTaskModal.value = false;
  const config = { ...weeklyTaskSettings, purchases: { ...weeklyTaskSettings.purchases } };
  if (weeklyTaskType.value === "recruit") batchSmartRecruitWeekly(config);
  else batchSmartBlackMarketWeekly(config);
};

// Dream Buy Modal Logic
// Black Market Purchase Modal Logic
const showBlackMarketPurchaseModal = ref(false);
const blackMarketPurchaseList = ref(createDefaultBlackMarketPurchaseList());

const openBlackMarketPurchaseModal = () => {
  blackMarketPurchaseList.value = normalizeBlackMarketPurchaseList(
    batchSettings.blackMarketPurchaseList?.length
      ? batchSettings.blackMarketPurchaseList
      : createDefaultBlackMarketPurchaseList(),
  ).map((item) => ({ ...item }));

  showBlackMarketPurchaseModal.value = true;
};

const addBlackMarketPurchaseItem = () => {
  blackMarketPurchaseList.value.push(createBlackMarketPurchaseEntry());
};

const applyBlackMarketCatalogItem = (index, itemId) => {
  blackMarketPurchaseList.value[index] = {
    ...blackMarketPurchaseList.value[index],
    ...createBlackMarketPurchaseEntry(itemId),
  };
};

const removeBlackMarketPurchaseItem = (index) => {
  blackMarketPurchaseList.value.splice(index, 1);
};

const resetBlackMarketPurchaseList = () => {
  blackMarketPurchaseList.value = createDefaultBlackMarketPurchaseList();
};

const saveBlackMarketPurchaseConfig = () => {
  if (blackMarketPurchaseList.value.some(item => !Number.isSafeInteger(Number(item.itemId)) || Number(item.itemId) <= 0 || !Number.isInteger(Number(item.discount)) || Number(item.discount) < 1 || Number(item.discount) > 10)) {
    message.error("请选择有效物品，并填写1至10的整数折扣");
    return;
  }
  const normalized = normalizeBlackMarketPurchaseList(
    blackMarketPurchaseList.value,
  );

  if (normalized.length === 0) {
    message.error("请至少配置一项黑市采购条目");
    return;
  }

  batchSettings.blackMarketPurchaseList = normalized;
  saveBatchSettings();

  showBlackMarketPurchaseModal.value = false;
  message.success("黑市采购清单已保存");
};

const showDreamBuyModal = ref(false);
const dreamBuyList = ref([]);

const openDreamBuyModal = () => {
  // Load saved settings
  dreamBuyList.value = batchSettings.dreamPurchaseList || [];
  showDreamBuyModal.value = true;
};

const toggleDreamItem = (itemKey, checked) => {
  if (checked) {
    if (!dreamBuyList.value.includes(itemKey)) {
      dreamBuyList.value.push(itemKey);
    }
  } else {
    dreamBuyList.value = dreamBuyList.value.filter((k) => k !== itemKey);
  }
};

const saveDreamBuyConfig = () => {
  // Save settings
  batchSettings.dreamPurchaseList = [...dreamBuyList.value];
  saveBatchSettings();

  showDreamBuyModal.value = false;
  message.success("梦境购买配置已保存");
};

const selectGoldItems = () => {
  const newSelection = new Set(dreamBuyList.value);

  for (const merchantId in goldItemsConfig) {
    const items = goldItemsConfig[merchantId];
    items.forEach((index) => {
      newSelection.add(`${merchantId}-${index}`);
    });
  }

  dreamBuyList.value = Array.from(newSelection);
};

const selectAllItems = () => {
  const newSelection = new Set(dreamBuyList.value);

  for (const merchantId in merchantConfig) {
    const items = merchantConfig[merchantId].items;
    items.forEach((_, index) => {
      newSelection.add(`${merchantId}-${index}`);
    });
  }

  dreamBuyList.value = Array.from(newSelection);
};

const clearAllItems = () => {
  dreamBuyList.value = [];
};

// 注: formationOptions, bossTimesOptions 已从 @/utils/batch 导入

const loadSettings = (tokenId) => {
  try {
    const raw = localStorage.getItem(`daily-settings:${tokenId}`);
    const defaultSettings = {
      arenaFormation: 1,
      towerFormation: 1,
      bossFormation: 1,
      bossTimes: 2,
      claimBottle: true,
      payRecruit: false,
      openBox: false,
      autoDiamondBoxPaidRecruit: false,
      arenaEnable: true,
      claimHangUp: true,
      claimEmail: true,
      mondayMailCleanup: false,
  mondayNightmareStarOnce: false,
      blackMarketPurchase: true,
      blackMarketDiscountPurchase: false,
      holyBeastFragmentPurchase: false,
      whiteJadePurchase: false,
      mondayResourcePurchase: false,
      apexDailyEnable: false,
      matchRoomEnable: true,
      studyEnable: true,
      dreamEnable: true,
      genieSweepEnable: false,
  genieChallengeEnable: false,
      monthlyFishTopUpEnable: true,
      monthlyArenaTopUpEnable: true,
    };
    return raw ? { ...defaultSettings, ...JSON.parse(raw) } : defaultSettings;
  } catch (error) {
    console.error("Failed to load settings:", error);
    return null;
  }
};

const openSettings = (token) => {
  currentSettingsTokenId.value = token.id;
  currentSettingsTokenName.value = token.name;
  const saved = loadSettings(token.id);
  Object.assign(currentSettings, saved);
  showSettingsModal.value = true;
};

const saveSettings = () => {
  if (currentSettingsTokenId.value) {
    localStorage.setItem(
      `daily-settings:${currentSettingsTokenId.value}`,
      JSON.stringify(currentSettings),
    );
    message.success(`已保存 ${currentSettingsTokenName.value} 的设置`);
    showSettingsModal.value = false;
  }
};

// Task Template Functions
const openTaskTemplateModal = () => {
  // 加载模板列表
  loadTaskTemplates();
  // 重置当前模板
  Object.assign(currentTemplate, {
    arenaFormation: 1,
    towerFormation: 1,
    bossFormation: 1,
    bossTimes: 2,
    claimBottle: true,
    payRecruit: false,
    openBox: false,
    autoDiamondBoxPaidRecruit: false,
    arenaEnable: true,
    claimHangUp: true,
    claimEmail: true,
    mondayMailCleanup: false,
  mondayNightmareStarOnce: false,
    blackMarketPurchase: true,
    blackMarketDiscountPurchase: false,
    holyBeastFragmentPurchase: false,
    whiteJadePurchase: false,
    mondayResourcePurchase: false,
    apexDailyEnable: false,
    matchRoomEnable: true,
    studyEnable: true,
    dreamEnable: true,
    genieSweepEnable: false,
  genieChallengeEnable: false,
    monthlyFishTopUpEnable: true,
    monthlyArenaTopUpEnable: true,
  });
  currentTemplateName.value = "";
  showTaskTemplateModal.value = true;
};

const loadTaskTemplates = () => {
  const templates = localStorage.getItem("task-templates");
  const parsed = templates ? JSON.parse(templates) : [];
  taskTemplates.value = parsed;
  return parsed;
};

const openApplyTemplateModal = () => {
  // 加载模板列表
  loadTaskTemplates();
  // 重置选择
  selectedTemplateId.value = null;
  selectedTokensForApply.value = [];
  showApplyTemplateModal.value = true;
};

const handleSelectAllForApply = (checked) => {
  if (checked) {
    selectedTokensForApply.value = sortedTokens.value.map((token) => token.id);
  } else {
    selectedTokensForApply.value = [];
  }
};

const applyTemplate = () => {
  if (!selectedTemplateId.value || selectedTokensForApply.value.length === 0) {
    message.error("请选择模板和要应用的账号");
    return;
  }

  // 找到选中的模板
  const templates = loadTaskTemplates();
  const template = templates.find((t) => t.id === selectedTemplateId.value);
  if (!template) {
    message.error("模板不存在");
    return;
  }

  // 应用模板到选中的账号
  let successCount = 0;
  selectedTokensForApply.value.forEach((tokenId) => {
    // 保存账号设置时同时保存模板ID
    const accountSettings = {
      ...template.settings,
      templateId: template.id, // 记录模板ID
    };
    localStorage.setItem(
      `daily-settings:${tokenId}`,
      JSON.stringify(accountSettings),
    );
    successCount++;
  });

  message.success(`已成功应用模板到 ${successCount} 个账号`);
  showApplyTemplateModal.value = false;
};

// Template Manager Functions
const openTemplateManagerModal = () => {
  // 加载模板列表
  loadTaskTemplates();
  showTemplateManagerModal.value = true;
};

const openEditTemplateModal = (template) => {
  // 加载模板数据到当前编辑模板
  resetTemplateForm();
  currentTemplateId.value = template.id;
  currentTemplateName.value = template.name;
  Object.assign(currentTemplate, template.settings);
  showTaskTemplateModal.value = true;
};

const updateTaskTemplate = () => {
  if (!currentTemplateName.value.trim()) {
    message.error("请输入模板名称");
    return;
  }

  // 找到并更新模板
  const templates = loadTaskTemplates();
  const templateIndex = templates.findIndex(
    (t) => t.id === currentTemplateId.value,
  );
  if (templateIndex === -1) {
    message.error("模板不存在");
    return;
  }

  // 更新模板
  templates[templateIndex] = {
    ...templates[templateIndex],
    name: currentTemplateName.value.trim(),
    settings: {
      ...currentTemplate,
    },
    updatedAt: new Date().toISOString(),
  };

  // 保存模板到localStorage
  localStorage.setItem("task-templates", JSON.stringify(templates));

  // 更新模板列表
  taskTemplates.value = templates;

  message.success(`已更新模板 "${templates[templateIndex].name}"`);
  showTaskTemplateModal.value = false;

  // 重置编辑状态
  resetTemplateForm();
};

const deleteTaskTemplate = (templateId) => {
  // 确认删除
  if (confirm("确定要删除这个模板吗？")) {
    // 找到并删除模板
    const templates = loadTaskTemplates();
    const filteredTemplates = templates.filter((t) => t.id !== templateId);

    // 保存模板到localStorage
    localStorage.setItem("task-templates", JSON.stringify(filteredTemplates));

    // 更新模板列表
    taskTemplates.value = filteredTemplates;

    message.success("模板已删除");
  }
};

const resetTemplateForm = () => {
  currentTemplateId.value = null;
  currentTemplateName.value = "";
  Object.assign(currentTemplate, {
    arenaFormation: 1,
    towerFormation: 1,
    bossFormation: 1,
    bossTimes: 2,
    claimBottle: true,
    payRecruit: false,
    openBox: false,
    autoDiamondBoxPaidRecruit: false,
    arenaEnable: true,
    claimHangUp: true,
    claimEmail: true,
    mondayMailCleanup: false,
  mondayNightmareStarOnce: false,
    blackMarketPurchase: true,
    blackMarketDiscountPurchase: false,
    holyBeastFragmentPurchase: false,
    whiteJadePurchase: false,
    mondayResourcePurchase: false,
    apexDailyEnable: false,
    matchRoomEnable: true,
    studyEnable: true,
    dreamEnable: true,
    genieSweepEnable: false,
  genieChallengeEnable: false,
    monthlyFishTopUpEnable: true,
    monthlyArenaTopUpEnable: true,
  });
};

const openAccountTemplateModal = () => {
  // 加载账号模板引用关系
  loadAccountTemplateReferences();
  showAccountTemplateModal.value = true;
};

const loadAccountTemplateReferences = () => {
  const templates = loadTaskTemplates();
  const references = [];

  // 遍历所有账号，获取其模板引用
  sortedTokens.value.forEach((token) => {
    const settingsStr = localStorage.getItem(`daily-settings:${token.id}`);
    if (settingsStr) {
      try {
        const settings = JSON.parse(settingsStr);
        const templateId = settings.templateId;
        const template = templates.find((t) => t.id === templateId);

        references.push({
          tokenId: token.id,
          tokenName: token.name,
          templateId: templateId,
          templateName: template ? template.name : "未引用模板",
        });
      } catch (e) {
        console.error(`解析账号 ${token.name} 的设置失败:`, e);
      }
    } else {
      // 没有设置的账号
      references.push({
        tokenId: token.id,
        tokenName: token.name,
        templateId: null,
        templateName: "未引用模板",
      });
    }
  });

  accountTemplateReferences.value = references;
  filteredAccountTemplates.value = references;
};

const filterAccountTemplates = () => {
  if (!selectedTemplateForFilter.value) {
    filteredAccountTemplates.value = accountTemplateReferences.value;
  } else {
    filteredAccountTemplates.value = accountTemplateReferences.value.filter(
      (item) => item.templateId === selectedTemplateForFilter.value,
    );
  }
};

const openNewTemplateModal = () => {
  // 重置表单，准备创建新模板
  resetTemplateForm();
  showTaskTemplateModal.value = true;
};

// 修改saveTaskTemplate函数，支持新增和编辑
const saveTaskTemplate = () => {
  if (!currentTemplateName.value.trim()) {
    message.error("请输入模板名称");
    return;
  }

  const templates = loadTaskTemplates();

  if (currentTemplateId.value) {
    // 更新现有模板
    updateTaskTemplate();
  } else {
    // 创建新模板
    const template = {
      id: Date.now().toString(),
      name: currentTemplateName.value.trim(),
      settings: {
        ...currentTemplate,
      },
      createdAt: new Date().toISOString(),
    };

    // 添加新模板
    templates.push(template);
    localStorage.setItem("task-templates", JSON.stringify(templates));

    // 更新模板列表
    taskTemplates.value = templates;

    message.success(`已保存模板 "${template.name}"`);
    showTaskTemplateModal.value = false;

    // 重置表单
    resetTemplateForm();
  }
};

const currentRunningTokenId = ref(null);
const currentProgress = ref(0);
const logs = ref([]);
const logContainer = ref(null);
const autoScrollLog = ref(true);
const filterErrorsOnly = ref(false);
const errorCount = computed(() => {
  return logs.value.filter((log) => log.type === "error").length;
});

const filteredLogs = computed(() => {
  if (filterErrorsOnly.value) {
    return logs.value.filter((log) => log.type === "error");
  }
  return logs.value;
});

const currentRunningTokenName = computed(() => {
  const t = tokens.value.find((x) => x.id === currentRunningTokenId.value);
  return t ? t.name : "";
});

const scrollLogToBottom = () => {
  if (!autoScrollLog.value) return;

  nextTick(() => {
    const scroll = () => {
      const container = logContainer.value;
      if (!container || !autoScrollLog.value) return;

      container.scrollTop = container.scrollHeight;
    };

    requestAnimationFrame(scroll);
    setTimeout(scroll, 0);
    setTimeout(scroll, 50);
  });
};

const handleVisibilityLogScroll = () => {
  if (!document.hidden) {
    scrollLogToBottom();
  }
};

// Selection logic
const isAllSelected = computed(
  () =>
    selectedTokens.value.length === tokens.value.length &&
    tokens.value.length > 0,
);
const isIndeterminate = computed(
  () =>
    selectedTokens.value.length > 0 &&
    selectedTokens.value.length < tokens.value.length,
);

const handleSelectAll = (checked) => {
  if (checked) {
    selectedTokens.value = sortedTokens.value.map((t) => t.id);
  } else {
    selectedTokens.value = [];
  }
};

const getStatusType = (tokenId) => {
  const status = tokenStatus.value[tokenId];
  if (status === "completed") return "success";
  if (status === "failed") return "error";
  if (status === "running") return "info";
  return "default";
};

const getStatusText = (tokenId) => {
  const status = tokenStatus.value[tokenId];
  if (status === "completed") return "已完成";
  if (status === "failed") return "失败";
  if (status === "stopped") return "已停止";
  if (status === "skipped") return "已跳过";
  if (status === "pending") return "待继续";
  if (status === "running") return "执行中";
  return "等待中";
};

// =====================
// Token分组管理相关方法
// =====================

/**
 * 创建新分组
 */
const createNewGroup = () => {
  if (!newGroupName.value.trim()) {
    message.warning("请输入分组名称");
    return;
  }

  const newGroup = tokenStore.createTokenGroup(
    newGroupName.value.trim(),
    newGroupColor.value,
  );

  // 添加选中的Token到新分组
  if (newGroupSelectedTokens.value.length > 0) {
    newGroupSelectedTokens.value.forEach((tokenId) => {
      tokenStore.addTokenToGroup(newGroup.id, tokenId);
    });
  }

  message.success("分组创建成功");
  newGroupName.value = "";
  newGroupColor.value = "#1677ff";
  newGroupSelectedTokens.value = [];
};

const selectAllNewGroup = () => {
  newGroupSelectedTokens.value = sortedTokens.value.map((t) => t.id);
};

const deselectAllNewGroup = () => {
  newGroupSelectedTokens.value = [];
};

/**
 * 删除分组
 */
const deleteGroup = (groupId) => {
  if (confirm("确定要删除这个分组吗？分组中的token不会被删除。")) {
    tokenStore.deleteTokenGroup(groupId);
    message.success("分组已删除");
  }
};

/**
 * 保存编辑的分组
 */
const saveEditGroup = () => {
  if (!editingGroupId.value) return;

  if (!editingGroupName.value.trim()) {
    message.warning("请输入分组名称");
    return;
  }

  tokenStore.updateTokenGroup(editingGroupId.value, {
    name: editingGroupName.value.trim(),
    color: editingGroupColor.value,
  });

  message.success("分组已更新");
  editingGroupId.value = null;
  editingGroupName.value = "";
  editingGroupColor.value = "";
};

/**
 * 开始编辑分组
 */
const startEditGroup = (groupId) => {
  const group = tokenGroups.value.find((g) => g.id === groupId);
  if (group) {
    editingGroupId.value = groupId;
    editingGroupName.value = group.name;
    editingGroupColor.value = group.color;
  }
};

/**
 * 取消编辑分组
 */
const cancelEditGroup = () => {
  editingGroupId.value = null;
  editingGroupName.value = "";
  editingGroupColor.value = "";
};

/**
 * 切换分组选择状态
 */
const toggleGroupSelection = (groupId) => {
  const index = selectedGroups.value.indexOf(groupId);
  if (index > -1) {
    selectedGroups.value.splice(index, 1);
  } else {
    selectedGroups.value.push(groupId);
  }

  // 更新selectedTokens
  updateSelectedTokensFromGroups();
};

/**
 * 判断分组是否被选中
 */
const isGroupSelected = (groupId) => {
  return selectedGroups.value.includes(groupId);
};

/**
 * 根据选中的分组更新selectedTokens
 */
const updateSelectedTokensFromGroups = () => {
  const tokenIds = new Set();

  selectedGroups.value.forEach((groupId) => {
    const validTokenIds = tokenStore.getValidGroupTokenIds(groupId);
    validTokenIds.forEach((id) => tokenIds.add(id));
  });

  setSelectedTokensInBatchOrder(Array.from(tokenIds));
};

/**
 * 一键清除所有分组选择
 */
const clearAllGroupSelection = () => {
  selectedGroups.value = [];
  selectedTokens.value = [];
};

/**
 * 添加token到分组
 */
const addTokenToSelectedGroup = (groupId, tokenId) => {
  tokenStore.addTokenToGroup(groupId, tokenId);
  message.success("已将token添加到分组");
};

/**
 * 从分组移除token
 */
const removeTokenFromSelectedGroup = (groupId, tokenId) => {
  tokenStore.removeTokenFromGroup(groupId, tokenId);
  message.success("已将token从分组移除");
};

/**
 * 获取分组中有效的token ID列表（用于模板中展示）
 */
const getValidGroupTokenIds = (groupId) => {
  return tokenStore.getValidGroupTokenIds(groupId);
};

/**
 * 获取分组中的token列表
 */
const getGroupTokenList = (groupId) => {
  const tokenIds = tokenStore.getValidGroupTokenIds(groupId);
  return tokens.value.filter((t) => tokenIds.includes(t.id));
};

// 注: pickArenaTargetId, FISH_TARGET, ARENA_TARGET, getTodayStartSec, isTodayAvailable, calculateMonthProgress 已从 @/utils/batch 导入

const addLog = (log) => {
  // 添加日志数据到数组
  logs.value.push(log);

  // 限制logs数组大小，防止内存占用过大
  const maxLogEntries = batchSettings.maxLogEntries || 1000;
  if (logs.value.length > maxLogEntries) {
    logs.value = logs.value.slice(-maxLogEntries);
  }

  scrollLogToBottom();
};

watch(autoScrollLog, (newValue) => {
  if (newValue) scrollLogToBottom();
});

watch(
  [() => filteredLogs.value.length, filterErrorsOnly],
  () => {
    scrollLogToBottom();
  },
  { flush: "post" },
);

const copyLogs = () => {
  if (logs.value.length === 0) {
    message.warning("没有可复制的日志");
    return;
  }
  const logText = logs.value
    .map((log) => `${log.time} ${log.message}`)
    .join("\n");
  navigator.clipboard
    .writeText(logText)
    .then(() => {
      message.success("日志已复制到剪贴板");
    })
    .catch((err) => {
      message.error("复制日志失败: " + err.message);
    });
};

const clearLogs = () => {
  logs.value = [];
  message.success("日志已清空");
};

const waitForConnection = async (
  tokenId,
  timeout = batchSettings.connectionTimeout,
) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const status = tokenStore.getWebSocketStatus(tokenId);
    if (shouldStop.value) {
      const error = new Error("批量任务已停止，取消等待连接");
      error.interrupted = true;
      throw error;
    }
    if (status === "connected") return true;
    if (status === "error" || status === "disconnected") return false;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
};

// 全局连接队列控制 - 限制并发连接数
const connectionQueue = { active: 0 };

// 定时任务按账号执行时的连接会话。任务模块原本会在每个任务的 finally 中
// 关闭连接，这里让同一账号的多个任务共享一条连接，账号任务全部完成后再统一释放。
const scheduledTokenSession = {
  active: false,
  tokenId: null,
  initialized: false,
  initResult: null,
  ownsConnection: false,
  slotAcquired: false,
};

let scheduledTaskExecutionActive = false;

const isScheduledTokenSession = (tokenId) =>
  scheduledTokenSession.active && scheduledTokenSession.tokenId === tokenId;

const beginScheduledTokenSession = (tokenId) => {
  scheduledTokenSession.active = true;
  scheduledTokenSession.tokenId = tokenId;
  scheduledTokenSession.initialized = false;
  scheduledTokenSession.initResult = null;
  scheduledTokenSession.ownsConnection = false;
  scheduledTokenSession.slotAcquired = false;
};

const endScheduledTokenSession = (tokenId, tokenName) => {
  if (!isScheduledTokenSession(tokenId)) return;

  const ownsConnection = scheduledTokenSession.ownsConnection;
  const slotAcquired = scheduledTokenSession.slotAcquired;

  // 先关闭会话标记，确保下面的真实关闭不会被 taskTokenStore 拦截。
  scheduledTokenSession.active = false;
  scheduledTokenSession.tokenId = null;
  scheduledTokenSession.initialized = false;
  scheduledTokenSession.initResult = null;
  scheduledTokenSession.ownsConnection = false;
  scheduledTokenSession.slotAcquired = false;

  if (ownsConnection) {
    tokenStore.closeWebSocketConnection(tokenId);
    if (slotAcquired) releaseConnectionSlot();
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `${tokenName} 本轮会话结束，连接已关闭 (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
      type: "info",
    });
  } else {
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `${tokenName} 本轮会话结束，保留原有连接`,
      type: "info",
    });
  }
};

const waitForConnectionSlot = async () => {
  while (connectionQueue.active >= batchSettings.maxActive) {
    if (shouldStop.value) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (shouldStop.value) {
    const error = new Error("批量任务已停止，取消等待连接槽位");
    error.interrupted = true;
    throw error;
  }
  connectionQueue.active++;
};

const releaseConnectionSlot = () => {
  if (connectionQueue.active > 0) {
    connectionQueue.active--;
  }
};

const ensureConnection = async (tokenId, maxRetries = 2, onSlotChange = null, options = {}) => {
  const latestToken = tokens.value.find((t) => t.id === tokenId);
  if (!latestToken) {
    throw new Error(`Token not found: ${tokenId}`);
  }

  // 同一账号会话内只初始化一次，后续任务直接复用连接和战斗版本数据。
  if (
    isScheduledTokenSession(tokenId) &&
    scheduledTokenSession.initialized
  ) {
    return scheduledTokenSession.initResult || true;
  }

  let acquiredSlot = false;
  try {
  const status = tokenStore.getWebSocketStatus(tokenId);
  let connected = status === "connected";

  if (!connected) {
    // 等待连接槽位，限制并发连接数
    await waitForConnectionSlot();
    acquiredSlot = true;
    onSlotChange?.(true);

    if (isScheduledTokenSession(tokenId)) {
      scheduledTokenSession.ownsConnection = true;
      scheduledTokenSession.slotAcquired = true;
    }

    addLog({
      time: new Date().toLocaleTimeString(),
      message: `${latestToken.name || tokenId} 正在连接... (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
      type: "info",
    });

    await options.beforeConnect?.();
    connected = await connectWithTokenRefresh({
      tokenId,
      getToken: (id) => tokens.value.find((token) => token.id === id),
      tokenStore,
      waitForConnection,
      maxRetries,
      reconnectDelay: batchSettings.reconnectDelay,
      shouldStop: () => shouldStop.value,
      log: (text, type) => addLog({ time: new Date().toLocaleTimeString(), message: `${latestToken.name || tokenId} ${text}`, type }),
    });
  }

  // Reused connections also pass the task's startup gate before initialization.
  await options.beforeConnect?.();
  // 连接成功，槽位保持占用，直到任务完成后手动释放

  // Initialize Game Data (Critical for Battle Version and Session)
  let mainLevelResult = null;
  let initialRoleResult = null;
  const initializeRequest = options.request || ((cmd, params, timeout) => tokenStore.sendMessageWithPromise(tokenId, cmd, params, timeout));
  try {
    // Fetch Role Info first (Standard flow)
    initialRoleResult = await initializeRequest(
      "role_getroleinfo",
      {},
      5000,
    );

    // Read-only tasks do not start a main-level battle.
    if (!options.readOnly) {
      // Fetch Battle Version
      const res = await initializeRequest(
        "fight_startlevel",
        {},
        5000,
      );
      mainLevelResult = res;
      if (res?.battleData?.version) {
        tokenStore.setBattleVersion(res.battleData.version);
      }
    }
  } catch (e) {
    if (options.readOnly) throw e;
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `${latestToken.name || tokenId} 初始化数据失败: ${e.message}`,
      type: "warning",
    });
  }

  if (isScheduledTokenSession(tokenId)) {
    scheduledTokenSession.initialized = true;
    scheduledTokenSession.initResult = options.readOnly ? initialRoleResult : mainLevelResult || true;
  }

  return options.readOnly ? initialRoleResult : mainLevelResult || true;
  } catch (error) {
    if (acquiredSlot) {
      try {
        if (tokenStore.closeWebSocketConnectionAsync) await tokenStore.closeWebSocketConnectionAsync(tokenId);
        else tokenStore.closeWebSocketConnection(tokenId);
      }
      finally {
        releaseConnectionSlot();
        onSlotChange?.(false);
        if (isScheduledTokenSession(tokenId)) {
          scheduledTokenSession.ownsConnection = false;
          scheduledTokenSession.slotAcquired = false;
        }
      }
    }
    throw error;
  }
};

// 任务模块使用的会话感知依赖：普通批量任务行为不变，定时任务会话期间
// 忽略模块内部的关闭/释放动作，避免每个子任务重复登录。
const taskIsRunning = {
  get value() {
    return isRunning.value;
  },
  set value(value) {
    if (scheduledTokenSession.active && value === false) return;
    isRunning.value = value;
  },
};

const taskShouldStop = {
  get value() {
    return shouldStop.value;
  },
  set value(value) {
    // 任务模块每次开始都会把停止标记重置为 false；如果用户已经点击停止，
    // 定时任务会话期间不能允许下一个子任务把停止请求清掉。
    if (
      scheduledTokenSession.active &&
      value === false &&
      shouldStop.value === true
    ) {
      return;
    }
    shouldStop.value = value;
  },
};

const taskCurrentRunningTokenId = {
  get value() {
    return currentRunningTokenId.value;
  },
  set value(value) {
    if (scheduledTokenSession.active && value === null) return;
    currentRunningTokenId.value = value;
  },
};

const taskReleaseConnectionSlot = () => {
  if (scheduledTokenSession.active) return;
  releaseConnectionSlot();
};

const taskAddLog = (log) => {
  // The scheduler logs connection cleanup once after the account finishes.
  if (
    scheduledTokenSession.active &&
    !["warning", "error"].includes(log?.type) &&
    typeof log?.message === "string" &&
    (log.message.includes("连接已关闭") || log.message.includes("断开连接"))
  ) {
    return;
  }
  addLog(log);
};

const taskTokenStore = new Proxy(tokenStore, {
  get(target, property) {
    if (property === "closeWebSocketConnection") {
      return (tokenId) => {
        if (isScheduledTokenSession(tokenId)) return;
        return target.closeWebSocketConnection(tokenId);
      };
    }

    const value = target[property];
    return typeof value === "function" ? value.bind(target) : value;
  },
});

const createTaskDeps = () => ({
  selectedTokens,
  tokens,
  tokenStatus,
  isRunning: taskIsRunning,
  shouldStop: taskShouldStop,
  ensureConnection,
  releaseConnectionSlot: taskReleaseConnectionSlot,
  connectionQueue,
  batchSettings,
  tokenStore: taskTokenStore,
  addLog: taskAddLog,
  message,
  currentRunningTokenId: taskCurrentRunningTokenId,
  // 延迟配置
  delayConfig: {
    command: batchSettings.commandDelay,
    task: batchSettings.taskDelay,
    action: batchSettings.actionDelay,
    battle: batchSettings.battleDelay,
    refresh: batchSettings.refreshDelay,
    long: batchSettings.longDelay,
  },
  // 其他特定依赖
  logs,
  logContainer,
  autoScrollLog,
  nextTick,
  // 设置相关
  currentSettings,
  helperSettings,
  activityWeek: getCurrentActivityWeek,
  // 功法赠送相关
  recipientIdInput,
  recipientInfo,
  securityPassword,
  giftQuantity,
  // 竞技场相关辅助函数
  pickArenaTargetId,
  getTodayStartSec,
  isTodayAvailable,
  calculateMonthProgress,
  // 配置加载函数
  loadSettings,
});

// 初始化任务模块
const { batchClaimClubEventRewards, batchCleanupSystemMail, batchUnlockStudySkins, batchDeleteLordReports } = createTasksAltUtilities({ ...createTaskDeps(), isScheduledSession: isScheduledTokenSession });
const tasksHangUp = createTasksHangUp(createTaskDeps());
const {
  claimHangUpRewards,
  batchUpgradeHangUpAndClaimOrderRewards,
  batchAddHangUpTime,
  batchStudy,
  batchclubsign,
  batchWarGuessCheer,
} = tasksHangUp;

const tasksBottle = createTasksBottle(createTaskDeps());
const { resetBottles, batchlingguanzi } = tasksBottle;

const tasksTower = createTasksTower(createTaskDeps());
const {
  climbTower,
  climbWeirdTower,
  batchWeirdTower,
  batchNightmareStarOnce,
  batchClaimFreeEnergy,
  skinChallenge,
  batchUseItems,
  batchMergeItems,
} = tasksTower;

const tasksItem = createTasksItem(createTaskDeps());
const { batchAltAccountRefine } = createTasksRefine(createTaskDeps());
const { batchClaimCollectionRewards, batchClaimCardCollectionRewards } = createTasksCollectionRewards(createTaskDeps());
const { batchBuyRedFeatherWithPearls, batchBuyBaguaWithPearls, batchBuyPearlFish } = createConfirmedPearlFishTasks(createTaskDeps(), {
  isBusy: () => isRunning.value && !scheduledTokenSession.active,
  onCancel: () => {
    if (scheduledTokenSession.active) shouldStop.value = true;
    addLog({ time: new Date().toLocaleTimeString(), message: "已取消珍珠采购，未执行任务", type: "info" });
  },
  confirm: ({ taskName, names, autoUpgrade }) => new Promise(resolve => {
    const descriptions = {
      batchBuyRedFeatherWithPearls: "每条60珍珠，补齐当前最高星赤羽升至4星所缺数量。",
      batchBuyBaguaWithPearls: "赤羽升4星材料补齐后，用剩余珍珠购买八卦鱼，每条75珍珠。",
      batchBuyPearlFish: "先以每条60珍珠补齐赤羽升4星所缺数量，再用剩余珍珠购买八卦鱼（75珍珠/条）。",
    };
    dialog.warning({
      title: "确认珍珠采购",
      content: `将对${names.length}个账号执行珍珠采购：${names.join("、")}。${descriptions[taskName]}${autoUpgrade ? "实际采购后自动升星：赤羽最多4星，八卦最多5星。" : "本次不自动升星。"}实际采购后给吕布佩戴最高星赤羽、给诸葛亮佩戴最高星八卦；未购买的鱼灵不调整。此操作会消耗珍珠${autoUpgrade ? "和鱼灵升星材料" : ""}。`,
      positiveText: "确认采购",
      negativeText: "取消",
      maskClosable: false,
      onPositiveClick: () => { resolve(true); },
      onNegativeClick: () => { resolve(false); },
      onClose: () => { resolve(false); },
    });
  }),
});
const { batchMergePets } = createConfirmedPetMergeTask(createTaskDeps(), {
  isBusy: () => isRunning.value && !scheduledTokenSession.active,
  onCancel: () => { if (scheduledTokenSession.active) shouldStop.value = true; },
  confirm: ({ names, maxColor }) => new Promise(resolve => {
    dialog.warning({
      title: "确认宠物合成",
      content: `将为${names.length}个账号自动合成宠物：${names.join("、")}。合成范围：${["", "白", "绿", "蓝", "紫", "橙", "红"][maxColor]}色及以下。先使用库存白、绿、蓝宠物蛋，槽位满时合成腾位，再继续开蛋，直到蛋耗尽且无可合成配对或无法腾位。同品质配对，跳过当前佩戴和锁定宠物；紫色及以上继承较高等级宠物（同等级优先靠前槽位）。合成可能失败，两只原宠物会发生变化。`,
      positiveText: "确认合成", negativeText: "取消", maskClosable: false,
      onPositiveClick: () => { resolve(true); },
      onNegativeClick: () => { resolve(false); },
      onClose: () => { resolve(false); },
    });
  }),
});
const {
  batchOpenBox,
  batchOpenBoxByPoints,
  batchClaimBoxPointReward,
  batchClaimWeeklyActivityBenefit,
  batchSmartBoxWeekly,
  batchSmartRecruitWeekly,
  batchSmartBlackMarketWeekly,
  batchUseWarehouseItems,
  batchFish,
  batchRecruit,
  batchAutoStarBook,
  batchAwakenHeroSkills,
  batchHeroLevelUpgrade,
  batchUpgradeLordTo6000,
  batchAdjustEarlyMainLevelFormation,
  batchAdjustMainLevelFormation,
  batchAdjustBeginnerFormation,
  batchEmptyFormation,
  batchChallengeGroupGenie,
  batchChallengeThreeKingdomsGenie,
  batchClaimPeachTasks,
  batchGenieSweep,
  batchAltGenieSweep,
  batchUpgradeCrystal,
  batchUpgradeEquipment,
  batchReplaceBestFishArtifact,
  batchUpgradeAllPets,
  batchActivatePetBooks,
  batchAltMergeAndEquipPets,
  batchEquipHighestLevelPet,
  batchClaimGachaRewards,
  batchUpgradeShoeToy,
  batchMaxWarriorLegionTech,
  batchClaimAchievementRewards,
  batchClaimMailAttachments,
} = tasksItem;

const confirmUpgradeLordTo6000 = () => {
  if (selectedTokens.value.length === 0) {
    message.warning("请至少选择一个账号执行主公升级");
    return;
  }
  const selectedNames = selectedTokens.value.map((tokenId) => {
    const token = tokens.value.find((item) => item.id === tokenId);
    return token?.name || tokenId;
  });
  dialog.warning({
    title: "确认升级主公",
    content: `确定要将所选${selectedNames.length}个账号的主公持续升级至6000级吗？该操作会消耗大量金币和进阶石。账号：${selectedNames.join("、")}`,
    positiveText: "确认升级",
    negativeText: "取消",
    onPositiveClick: () => batchUpgradeLordTo6000(),
  });
};

const { batchRechargeStandard, queryRechargeExchangeItems, batchRechargeExchange, rechargeExchangeOpen, rechargeExchangePreviews } = createTasksRecharge({ ...createTaskDeps(), isScheduled: () => scheduledTaskExecutionActive, isScheduledSession: isScheduledTokenSession });
const { batchRechargeStandard: batchCampfireLottery } = createTasksRecharge({ ...createTaskDeps(), isScheduled: () => scheduledTaskExecutionActive, isScheduledSession: isScheduledTokenSession }, { label: "篝火奇遇全量抽奖", runStandard: runCampfireLottery });
const { batchRechargeStandard: batchPhotoWhiteJade } = createTasksRecharge({ ...createTaskDeps(), isScheduled: () => scheduledTaskExecutionActive, isScheduledSession: isScheduledTokenSession }, { label: "闲来入镜兑换白玉", runStandard: runPhotoWhiteJade });
const { batchRechargeStandard: batchPhotoStandard, queryRechargeExchangeItems: queryPhotoExchangeItems, batchRechargeExchange: batchPhotoExchange, rechargeExchangeOpen: photoExchangeOpen, rechargeExchangePreviews: photoExchangePreviews } = createTasksRecharge({ ...createTaskDeps(), isScheduled: () => scheduledTaskExecutionActive, isScheduledSession: isScheduledTokenSession }, { label: "闲来入镜", loadCatalog: loadPhotoExchangeCatalog, exchangeItems: exchangePhotoItems, runStandard: runPhotoStandard });
const tasksDungeon = createTasksDungeon(createTaskDeps());
const {
  batchmengjing,
  batchBuyDreamItems,
  batchClaimConsumptionRewards,
  batchUseConsumptionActivityItems,
} = tasksDungeon;

const tasksArena = createTasksArena(createTaskDeps());
const { batcharenafight, batchTopUpFish, batchTopUpGoldFish, batchTopUpArena } =
  tasksArena;

const tasksStore = createTasksStore(createTaskDeps());
const {
  batchJoinLegion,
  batchCheerShopPurchase,
  batchApexShopExchange,
  legion_storebuygoods,
  legionStoreBuyWhiteJade,
  legionStoreBuySkinCoins,
  store_syncpurchaseconfig,
  store_purchase,
  store_discount_purchase,
  batchRedeemCodes,
  collection_claimfreereward,
} = tasksStore;

const { batchRechargeStandard: batchLegacyFullGift } = createTasksRecharge({
  ...createTaskDeps(),
  isScheduled: () => scheduledTaskExecutionActive,
  isScheduledSession: isScheduledTokenSession,
}, {
  label: "全量功法残卷赠送",
  runStandard: context => runLegacyFullGift({
    ...context,
    recipientId: Number(batchSettings.receiverId),
    password: batchSettings.password,
  }),
});

const tasksLegacy = createTasksLegacy(createTaskDeps());
const {
  batchLegacyClaim,
  batchLegacyBeginHangUp,
  batchLegacyClaimChargeReward,
  batchLegacyGiftSendEnhanced,
} = tasksLegacy;

const tasksSalt = createTasksSalt(createTaskDeps());
const { batchSaltSignup } = tasksSalt;
const { batchSaltBattle, previewSaltBattle, saltBattlePreviews, saltBattlePreviewOpen } = createTasksSaltBattle({ ...createTaskDeps(), isScheduled: () => scheduledTaskExecutionActive, isScheduledSession: isScheduledTokenSession });
const { batchCampChallenge } = createTasksCamp(createTaskDeps());
const signupCheerTasks = createTasksSignupCheer(createTaskDeps());
const { batchCampSignup, batchPeachSignup } = signupCheerTasks;
const batchGoldenCheer = (options = {}) => signupCheerTasks.batchGoldenCheer({ legionId: batchSettings.goldenCheerLegionId, expectedPhase: batchSettings.goldenCheerPhase, ...options });
const showGoldenCheerModal = ref(false);
const goldenCheerLoading = ref(false);
const goldenCheerOptions = ref([]);
const refreshGoldenCheerOptions = async (scheduled = false) => {
  const id = (scheduled ? taskForm.selectedTokens : selectedTokens.value)[0];
  if (!id) { message.warning("请先选择一个账号"); return; }
  if (isRunning.value) return;
  goldenCheerLoading.value = true;
  isRunning.value = true;
  shouldStop.value = false;
  try {
    const { window, list } = await signupCheerTasks.fetchGoldenCheerList(id);
    goldenCheerOptions.value = list.map(row => ({ label: `${row.name || row.id}（胜场 ${row.sOWinCnt || 0}）`, value: Number(row.id) }));
    if (scheduled) {
      const settings = taskForm.taskConfig.batchGoldenCheer;
      if (settings.expectedPhase !== window.phase || !list.some(row => Number(row.id) === Number(settings.legionId))) settings.legionId = null;
      settings.expectedPhase = window.phase;
    } else {
      if (batchSettings.goldenCheerPhase !== window.phase || !list.some(row => Number(row.id) === Number(batchSettings.goldenCheerLegionId))) batchSettings.goldenCheerLegionId = null;
      batchSettings.goldenCheerPhase = window.phase;
    }
  } catch (error) {
    goldenCheerOptions.value = [];
    message.error(error.message);
  } finally { goldenCheerLoading.value = false; isRunning.value = false; }
};
const handleGoldenCheer = async () => {
  showGoldenCheerModal.value = false;
  await batchGoldenCheer();
};

const { finishFeudatoryBatch, batchReleaseFeudatory, pushFeudatoryInfo, batchAutoFeudatory, batchCheckSaltMasters, pushSaltMasterInfo } = createTasksFeudatory(createTaskDeps());
const tasksMainLevel = createTasksMainLevel(createTaskDeps());
const { batchPushMainLevelInfo, pushMainLevelInfo } = tasksMainLevel;

const tasksFootball = createTasksFootball(createTaskDeps());
const { batchFootballBet } = tasksFootball;

const { batchMatchRoom } = createTasksMatchRoom(createTaskDeps());

const tasksApex = createTasksApex(createTaskDeps());
const { batchApexGuess } = tasksApex;

const { queryRechargeExchangeItems: queryBlessingShopItems, batchRechargeExchange: batchBlessingShopExchange,
  rechargeExchangeOpen: blessingShopOpen, rechargeExchangePreviews: blessingShopPreviews } = createTasksRecharge(
    createTaskDeps(), { label: "赐福活动商店", loadCatalog: loadBlessingShopCatalog, exchangeItems: exchangeBlessingItems });

const tasksXuanwuBlessing = createTasksXuanwuBlessing(createTaskDeps());
const { batchXuanwuBlessing, batchExchangeXuanwuPetCookies } =
  tasksXuanwuBlessing;

// 只允许调用明确登记的任务，导入的任务名称不能执行任意代码。
const getScheduledTaskFunction = (name) => {
  const registry = {
    batchCheerShopPurchase,
    batchApexShopExchange,
    batchClaimCollectionRewards,
    batchClaimCardCollectionRewards,
    startBatch,
    claimHangUpRewards,
    batchAddHangUpTime,
    resetBottles,
    batchlingguanzi,
    climbTower,
    batchWeirdTower,
    batchNightmareStarOnce,
    batchOpenBox,
    batchOpenBoxByPoints,
    batchClaimBoxPointReward,
    batchClaimWeeklyActivityBenefit,
    batchSmartBoxWeekly,
    batchSmartRecruitWeekly,
    batchSmartBlackMarketWeekly,
    batchUseWarehouseItems,
    batchUpgradeEquipment,
    batchReplaceBestFishArtifact,
    batchRedeemCodes,
    batchFish,
    batchRecruit,
    batchmengjing,
    batchclubsign,
    batchSaltSignup,
    batchSaltBattle,
    batchCampSignup,
    batchPeachSignup,
    batchGoldenCheer,
    batchCampChallenge,
    batchCampfireLottery,
    batcharenafight,
    batchTopUpFish,
    batchTopUpGoldFish,
    batchJoinLegion,
    batchUpgradeCrystal,
    batchClaimGachaRewards,
    batchUpgradeAllPets,
    batchActivatePetBooks,
    batchAltMergeAndEquipPets,
    batchEquipHighestLevelPet,
    batchMergePets,
    batchMaxWarriorLegionTech,
    batchClaimAchievementRewards,
    batchClaimMailAttachments,
    batchAwakenHeroSkills,
    batchAltAccountRefine,
    batchBuyRedFeatherWithPearls,
    batchBuyBaguaWithPearls,
    batchBuyPearlFish,
    batchTopUpArena,
    skinChallenge,
    legion_storebuygoods,
    legionStoreBuyWhiteJade,
    store_purchase,
    store_discount_purchase,
    collection_claimfreereward,
    batchLegacyClaim,
    batchLegacyBeginHangUp,
    batchLegacyClaimChargeReward,
    batchLegacyGiftSendEnhanced,
    batchLegacyFullGift,
    batchClaimPeachTasks,
    batchGenieSweep,
    batchAltGenieSweep,
    batchChallengeGroupGenie,
    batchChallengeThreeKingdomsGenie,
    batchPushMainLevelInfo,
    batchCheckSaltMasters,
    batchAutoFeudatory,
    batchReleaseFeudatory,
    batchAdjustEarlyMainLevelFormation,
    batchAdjustMainLevelFormation,
    batchUpgradeHangUpAndClaimOrderRewards,
    batchUnlockStudySkins,
    batchDeleteLordReports,
    batchCleanupSystemMail,
    batchClaimClubEventRewards,
    batchXuanwuBlessing,
    batchClaimConsumptionRewards,
    batchRechargeStandard,
    batchPhotoStandard,
    batchPhotoWhiteJade,
    batchUseConsumptionActivityItems,
    batchExchangeXuanwuPetCookies,
    climbWeirdTower,
    batchUseItems,
    batchMergeItems,
    batchClaimFreeEnergy,
    batchStudy,
    legionStoreBuySkinCoins,
    batchAutoStarBook,
    batchBuyDreamItems,
    batchFootballBet,
    batchApexGuess,
    batchMatchRoom,
    store_syncpurchaseconfig,
  };
  return Object.hasOwn(registry, name) ? registry[name] : undefined;
};

// 盐杯竞猜 pick 选择
const footballPick = ref(3);
const footballPickOptions = [
  { label: "主胜", value: 1 },
  { label: "平局", value: 2 },
  { label: "客胜", value: 3 },
];
const footballPickLabel = computed(() => {
  return footballPickOptions.find((o) => o.value === footballPick.value)?.label || "";
});
const onFootballPickChange = async (val) => {
  footballPick.value = val;
  await batchFootballBet(val);
};

const clubSelectionOptions = computed(() => getClubOptions(tokens.value));
const selectClubAccounts = (clubId) => {
  if (clubId == null || isRunning.value) return;
  selectedGroups.value = [];
  selectedTokens.value = normalizeTokenIdsByBatchOrder(getClubTokenIds(tokens.value, clubId));
};
const batchFetchClubInfo = async () => {
  if (isRunning.value) return;
  const ids = tokens.value.map(t => t.id);
  isRunning.value = true;
  shouldStop.value = false;
  try {
    for (const id of ids) {
      if (shouldStop.value) break;
      let ownsSlot = false;
      const name = tokens.value.find(t => t.id === id)?.name || id;
      try {
        currentRunningTokenId.value = id;
        await ensureConnection(id, 2, owned => { ownsSlot = owned; });
        if (shouldStop.value) break;
        const club = await tokenStore.refreshTokenClubInfo(id);
        addLog({ time: new Date().toLocaleTimeString(), type: 'success', message: `${name}：${club.id ? `${club.name}（${club.id}）` : '未加入俱乐部'}` });
      } catch (error) {
        addLog({ time: new Date().toLocaleTimeString(), type: 'error', message: `${name} 俱乐部信息获取失败，保留上次记录：${error.message}` });
      } finally {
        if (ownsSlot) {
          try { tokenStore.closeWebSocketConnection(id); }
          finally { releaseConnectionSlot(); }
        }
      }
    }
  } finally {
    currentRunningTokenId.value = null;
    isRunning.value = false;
  }
};

const startBatch = async () => {
  if (isRunning.value && !scheduledTaskExecutionActive) return;
  if (selectedTokens.value.length === 0) return;
  selectedTokens.value = normalizeTokenIdsByBatchOrder(selectedTokens.value);
  isRunning.value = true;
  if (!scheduledTaskExecutionActive) shouldStop.value = false;
  const tokenIds = [...selectedTokens.value];
  tokenIds.forEach((id) => { tokenStatus.value[id] = "waiting"; tokenTaskWarnings.value[id] = []; tokenTaskReasons.value[id] = []; });
  const batchStartTime = new Date();
  const runToken = async (tokenId) => {
    if (shouldStop.value) { tokenStatus.value[tokenId] = "stopped"; tokenTaskReasons.value[tokenId] = ["用户停止，日常尚未开始"]; return; }
    const token = tokens.value.find((t) => t.id === tokenId);
    if (!token) { tokenStatus.value[tokenId] = "failed"; tokenTaskReasons.value[tokenId] = ["账号不存在，无法执行日常"]; return; }
    tokenStatus.value[tokenId] = "running";
    let ownsSlot = false;
    try {
      addLog({ time: new Date().toLocaleTimeString(), message: `=== 开始执行: ${token.name} ===`, type: "info" });
      await ensureConnection(tokenId, 2, (owned) => { ownsSlot = owned; });
      const runner = new DailyTaskRunner(tokenStore, {
        commandDelay: batchSettings.commandDelay,
        taskDelay: batchSettings.taskDelay,
      });
      const result = await runner.run(tokenId, {
        shouldStop: () => shouldStop.value,
        onLog: (log) => addLog({ ...log, message: `${token.name}: ${log.message}` }),
      });
      tokenStatus.value[tokenId] = getDailyRunStatus(result);
      tokenTaskWarnings.value[tokenId] = result.supplementalWarnings || [];
      tokenTaskReasons.value[tokenId] = result.reasons || [];
    } catch (error) {
      tokenTaskReasons.value[tokenId] = error.dailyReasons || [`日常任务：${error.message}`];
      tokenStatus.value[tokenId] = error.interrupted && !error.connectionLost ? "stopped" : "failed";
      addLog({ time: new Date().toLocaleTimeString(), message: `${token.name}: ${error.message}`, type: error.interrupted && !error.connectionLost ? "warning" : "error" });
    } finally {
      // 定时执行继续交给账号会话统一清理；普通执行只清理本次取得的连接。
      if (ownsSlot && !isScheduledTokenSession(tokenId)) {
        try { tokenStore.closeWebSocketConnection(tokenId); }
        finally { releaseConnectionSlot(); }
      }
    }
  };
  try {
    await Promise.all(tokenIds.map(runToken));
    if (!scheduledTaskExecutionActive) {
      const dailyRetryRounds = getScheduledTaskRetryRounds({
        selectedTasks: ["startBatch"],
        retryRounds: batchSettings.retryRounds,
      });
      const dailyRetryKey = retryStateKey({ id: "startBatch", occurrence: String(batchStartTime) });
      let dailyRetryState = readRetryState(dailyRetryKey) || { accounts: {} };
      const dailyFailedBefore = getBatchRetryTokenIds(tokenIds, tokenStatus.value, shouldStop.value);
      // The rounds that the failed accounts have used are not repeated.
      const dailyUsedRounds = dailyFailedBefore.length
        ? Math.max(...dailyFailedBefore.map((id) => getUsedRounds(dailyRetryState, id)))
        : 0;
      if (dailyFailedBefore.length) {
        const failedShare = tokenIds.length
          ? Math.round((dailyFailedBefore.length * 100) / tokenIds.length)
          : 0;
        addLog({ time: new Date().toLocaleTimeString(), message: `失败账号 ${dailyFailedBefore.length}/${tokenIds.length}（${failedShare}%），按配置补跑第${dailyUsedRounds + 1}/${dailyRetryRounds}轮日常`, type: "info" });
      }
      for (let retryRound = dailyUsedRounds + 1; retryRound <= dailyRetryRounds && !shouldStop.value; retryRound++) {
      const retryIds = getBatchRetryTokenIds(tokenIds, tokenStatus.value, shouldStop.value);
      for (const id of retryIds) {
        if (shouldStop.value) break;
        addLog({ time: new Date().toLocaleTimeString(), message: `${tokens.value.find(t => t.id === id)?.name || id}：失败账号第${retryRound}/${dailyRetryRounds}轮补跑日常`, type: "info" });
        tokenTaskReasons.value[id] = [];
        tokenTaskWarnings.value[id] = [];
        await runToken(id);
        dailyRetryState = recordAccountAttempt(dailyRetryState, id, tokenStatus.value[id]);
        writeRetryState(dailyRetryKey, dailyRetryState);
      }
      }
    }
  }
  finally {
    if (!scheduledTaskExecutionActive) {
      isRunning.value = false;
      currentRunningTokenId.value = null;
    }
  }
  if (!scheduledTaskExecutionActive) {
    if (shouldStop.value) message.info("批量任务已停止，再次开始将读取服务器状态补差");
    else if (tokenIds.some((id) => tokenStatus.value[id] !== "completed")) message.warning("本轮结束，仍有未完成任务，可再次开始继续");
    else message.success("批量任务执行结束");
    const results = tokenIds.map(id => ({ name: tokens.value.find(token => token.id === id)?.name || id,
      status: normalizeTaskResultStatus(tokenStatus.value[id]), reasons: tokenTaskReasons.value[id] || [], warnings: tokenTaskWarnings.value[id] || [] }));
    const report = formatBatchTaskNotification(results, batchStartTime);
    await sendNotifications(report.title, report.content);
  }
};

// 发送推送通知到所有已启用渠道
const sendNotifications = async (title, content, options = {}) => {
  const promises = [];

  if (
    !options.skipWxPusher &&
    batchSettings.wxpusherEnabled &&
    batchSettings.wxpusherAppToken &&
    batchSettings.wxpusherUids
  ) {
    promises.push(
      sendWxPusherMessage(
        { appToken: batchSettings.wxpusherAppToken, uids: batchSettings.wxpusherUids },
        title,
        content,
      )
        .then(() => addLog({ time: new Date().toLocaleTimeString(), message: "WxPusher 推送已发送", type: "success" }))
        .catch((err) => addLog({ time: new Date().toLocaleTimeString(), message: `WxPusher 推送失败: ${err.message}`, type: "error" })),
    );
  } else if (options.skipWxPusher) {
    addLog({
      time: new Date().toLocaleTimeString(),
      message: "已跳过定时任务完成通知的 WxPusher 推送，避免专项查询清单重复推送",
      type: "info",
    });
  }

  if (batchSettings.pushplusEnabled && batchSettings.pushplusToken) {
    promises.push(
      sendPushPlusMessage(batchSettings.pushplusToken, title, content)
        .then(() => addLog({ time: new Date().toLocaleTimeString(), message: "PushPlus 推送已发送", type: "success" }))
        .catch((err) => addLog({ time: new Date().toLocaleTimeString(), message: `PushPlus 推送失败: ${err.message}`, type: "error" })),
    );
  }

  await Promise.all(promises);
};

const testWxPusher = async () => {
  try {
    await sendWxPusherMessage(
      { appToken: batchSettings.wxpusherAppToken, uids: batchSettings.wxpusherUids },
      "✅ WxPusher 测试消息",
      "## WxPusher 推送配置成功\n\n批量日常任务完成后将自动推送通知到此账号。",
    );
    message.success("测试消息发送成功，请检查微信通知");
  } catch (err) {
    message.error(`发送失败: ${err.message}`);
  }
};

const testPushPlus = async () => {
  try {
    await sendPushPlusMessage(
      batchSettings.pushplusToken,
      "✅ PushPlus 测试消息",
      "## PushPlus 推送配置成功\n\n批量日常任务完成后将自动推送通知到此账号。",
    );
    message.success("测试消息发送成功，请检查微信通知");
  } catch (err) {
    message.error(`发送失败: ${err.message}`);
  }
};

const stopBatch = () => {
  shouldStop.value = true;
  addLog({
    time: new Date().toLocaleTimeString(),
    message: "正在停止...",
    type: "warning",
  });
};
</script>

<style scoped>

/* Task categories wrap into rows instead of using Naive UI's horizontal scroller. */
.batch-task-tabs :deep(.n-tabs-nav-scroll-content) {
  width: 100%;
}

.batch-task-tabs :deep(.n-tabs-wrapper) {
  display: flex;
  flex-wrap: wrap;
  width: 100%;
  column-gap: 24px;
}

.batch-task-tabs :deep(.v-x-scroll) {
  overflow: visible;
}

.batch-task-tabs :deep(.n-tabs-tab-pad),
.batch-task-tabs :deep(.n-tabs-scroll-padding),
.batch-task-tabs :deep(.n-tabs-bar),
.batch-task-tabs :deep(.n-tabs-nav-scroll-wrapper::before),
.batch-task-tabs :deep(.n-tabs-nav-scroll-wrapper::after) {
  display: none;
}

/* The built-in sliding bar only tracks one row; underline each active tab locally. */
.batch-task-tabs :deep(.n-tabs-tab) {
  position: relative;
}

.batch-task-tabs :deep(.n-tabs-tab--active::after) {
  content: "";
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 2px;
  border-radius: 1px;
  background-color: var(--n-bar-color);
}

.batch-daily-tasks {
  padding: 20px;
  height: calc(100vh - 64px);
  box-sizing: border-box;
  overflow: hidden;
  min-height: 0;
}

.main-layout {
  display: flex;
  gap: 20px;
  height: 100%;
  overflow: hidden;
  min-height: 0;
}

.left-column {
  flex: 1;
  overflow-y: auto;
  min-width: 0;
  min-height: 0;
  padding-right: 8px;
}

.right-column {
  width: 400px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  height: calc(100vh - 104px);
  max-height: calc(100vh - 104px);
  min-height: 0;
  position: sticky;
  top: 20px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.token-item {
  display: flex;
  align-items: center;
  min-width: 0;
  flex-wrap: wrap;
  overflow-wrap: anywhere;
}

.log-card {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.custom-card-header {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.card-title {
  font-size: 16px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.log-header-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: flex-end;
  flex-wrap: nowrap;
}

/* Cron Parser Styles */
.cron-parser {
  margin-top: 12px;
  padding: 12px;
  background-color: var(--bg-tertiary);
  border-radius: 8px;
}

.cron-validation {
  margin-bottom: 12px;
  padding: 8px;
  border-radius: 4px;
}

.cron-validation.success {
  background-color: rgba(24, 160, 88, 0.12);
}

.cron-validation.error {
  background-color: rgba(235, 87, 87, 0.12);
}

.cron-next-runs h4 {
  margin: 0 0 8px 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.cron-next-runs ul {
  list-style: none;
  padding: 0;
  margin: 0;
}

.cron-next-runs li {
  padding: 6px 0;
  font-size: 13px;
  color: var(--text-secondary);
  border-bottom: 1px solid var(--border-color);
}

.cron-next-runs li:last-child {
  border-bottom: none;
}

.log-card :deep(.n-card-content) {
  flex: 1 1 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  row-gap: 10px;
  overflow: hidden;
  min-height: 0;
  height: 100%;
}

.log-card :deep(.n-card-header) {
  flex: 0 0 auto;
}

.log-header-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.log-container {
  height: 100%;
  min-height: 0;
  max-height: 100%;
  overflow-y: scroll;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: auto;
  scrollbar-color: #8f96a3 #e8e8e8;
  background: #f5f5f5;
  border-radius: 4px;
  font-family: monospace;
}

.log-container::-webkit-scrollbar {
  width: 12px;
  height: 12px;
}

.log-container::-webkit-scrollbar-track {
  background: #e8e8e8;
  border-radius: 6px;
}

.log-container::-webkit-scrollbar-thumb {
  background: #8f96a3;
  border: 2px solid #e8e8e8;
  border-radius: 6px;
}

.log-container::-webkit-scrollbar-thumb:hover {
  background: #6f7785;
}

.log-content {
  padding: 10px;
}

.log-item {
  margin-bottom: 4px;
  font-size: 12px;
}

.log-item.error {
  color: #d03050;
}

.log-item.success {
  color: #18a058;
}

.log-item.warning {
  color: #f0a020;
}

.log-item.info {
  color: #333;
}

.time {
  color: #999;
  margin-right: 8px;
}

.token-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-right: 8px;
  gap: 4px;
  min-width: 0;
}

.token-row :deep(.n-checkbox) { min-width: 0; }
.token-row :deep(.n-checkbox__label) {
  min-width: 0;
  overflow-wrap: anywhere;
  white-space: normal;
}
.token-row > :deep(.n-button) { flex-shrink: 0; }

/* Settings Modal Styles */
.settings-grid {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.daily-settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.daily-settings-full {
  grid-column: 1 / -1;
}

.setting-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.setting-label {
  font-size: 14px;
  color: #666;
}

.setting-label-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.setting-description {
  color: #999;
  font-size: 12px;
  line-height: 1.4;
}

.setting-switches {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.daily-setting-switches {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.switch-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid #eee;
}

.switch-row:last-child {
  border-bottom: none;
}

.switch-label {
  font-size: 14px;
  color: #666;
}

.black-market-discount-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 10px 12px;
}

.black-market-discount-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid rgba(128, 128, 128, 0.2);
  border-radius: 6px;
  background: rgba(128, 128, 128, 0.05);
}

.black-market-discount-name {
  min-width: 0;
  font-size: 14px;
  white-space: nowrap;
}

.black-market-discount-input {
  width: 148px;
  min-width: 148px;
  flex: 0 0 148px;
}

.black-market-discount-input :deep(.n-input__input-el) {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* Responsive Design */
@media (max-width: 1200px) {
  .right-column {
    width: 380px;
  }
}

@media (max-width: 992px) {
  .batch-daily-tasks {
    height: auto;
    overflow: visible;
  }

  .main-layout {
    flex-direction: column;
    height: auto;
    overflow: visible;
  }

  .left-column {
    overflow-y: visible;
    padding-right: 0;
  }

  .right-column {
    width: 100%;
    height: auto;
    max-height: none;
    flex-shrink: 0;
    position: static;
    top: auto;
  }

  .log-card {
    height: auto;
  }

  .log-card :deep(.n-card-content) {
    flex: none;
    display: grid;
    grid-template-rows: auto 300px;
    height: auto;
    overflow: hidden;
  }

  .log-container {
    height: 100%;
    min-height: 300px;
    flex: none;
  }
}

@media (max-width: 768px) {
  .daily-settings-grid,
  .daily-setting-switches,
  .black-market-discount-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .batch-daily-tasks {
    padding: 12px;
    /* Use the natural document flow instead of a fixed 100vh so the page can
       actually scroll on mobile (100vh ignores the sticky navbar height and
       the dynamic iOS toolbars, which pushed content off-screen). */
    height: auto;
    overflow: visible;
  }

  .main-layout {
    height: auto;
    overflow: visible;
    flex-direction: column;
  }

  .left-column {
    overflow: visible;
    padding-right: 0;
    flex: none;
    height: auto;
  }

  .right-column {
    height: auto;
    max-height: none;
    width: 100%;
    flex: none;
    position: static;
    top: auto;
  }

  .page-header {
    flex-direction: column;
    gap: 12px;
    align-items: stretch;
  }

  /* Every nested flex row in the header must be able to wrap, otherwise the
     Chinese labels get squeezed into one character per line and the buttons
     overflow the viewport. */
  .header-title-row,
  .header-info-bar,
  .header-info-buttons,
  .header-action-bar,
  .setting-item {
    flex-wrap: wrap;
    width: 100%;
    min-width: 0;
  }

  .header-title-row h2 {
    flex: 0 0 auto;
    white-space: nowrap;
  }

  .header-info-bar {
    flex-direction: column;
  }

  .header-info-buttons {
    width: 100%;
  }

  .page-header .actions {
    display: flex;
    gap: 8px;
  }

  .log-card {
    height: auto !important;
  }

  .log-card :deep(.n-card-content) {
    flex: none !important;
    overflow: hidden !important;
    display: grid !important;
    grid-template-rows: auto 300px !important;
    height: auto !important;
  }

  .log-container {
    height: 100%;
    min-height: 300px;
    flex: none !important;
  }

  .log-header-controls {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }

  /* 批量功法残卷赠送样式 */
  .recipient-info:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.12);
  }

  /* 头像悬停效果 */
  .avatar-container:hover {
    transform: scale(1.05);
    box-shadow: 0 6px 16px rgba(102, 126, 234, 0.3);
  }

  /* 加载动画 */
  @keyframes spin {
    0% {
      transform: rotate(0deg);
    }

    100% {
      transform: rotate(360deg);
    }
  }

  /* Token分组管理样式 */
  .group-selection-section {
    padding: 12px;
    background-color: #f5f7fa;
    border-radius: 8px;
    border: 1px solid #e5e7eb;
  }

  .group-tag {
    padding: 8px 12px;
    border-radius: 6px;
    cursor: pointer;
    transition: all 0.3s ease;
    user-select: none;
    text-align: center;
    font-weight: 500;
  }

  .group-tag:hover {
    transform: translateY(-2px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  }

  .group-tag-selected {
    color: white;
    font-weight: 600;
  }

  /* 响应式设计 */
  @media (max-width: 600px) {
    .recipient-info {
      flex-direction: column;
      align-items: center;
      text-align: center;
    }

    .avatar-container {
      margin-bottom: 12px;
    }
  }
}
</style>
