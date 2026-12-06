<template>
  <main>
    <h1>自动蟠桃</h1>
    <p>从 NAS 工作台选择参与账号。启动后可关闭网页，后台继续登船和攻击。</p>
    <form @submit.prevent="openWorkbench">
      <label>NAS 工作台地址 <input type="url" required v-model="address" placeholder="https://"></label>
      <button>打开自动蟠桃</button>
      <p role="status">{{ error }}</p>
    </form>
  </main>
</template>
<script setup>
import { ref } from 'vue';
const address=ref(localStorage.getItem('peach-workbench') || '');
const error=ref('');
function openWorkbench() {
  const url=new URL(address.value);
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password) {
    error.value='请输入工作台的 HTTP 或 HTTPS 地址';
    return;
  }
  localStorage.setItem('peach-workbench',url.origin);
  location.assign(url.origin+'/#auto-peach');
}
</script>
