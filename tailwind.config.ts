/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
export default {
 content:['./client/src/**/*.{ts,tsx}'],
 theme:{
  colors:{transparent:'transparent',current:'currentColor',bg:'var(--bg)',background:'var(--bg)',surface:'var(--surface)',foreground:'var(--ink)',primary:'var(--primary)','primary-foreground':'var(--on-primary)',border:'var(--line)',muted:'var(--surface-2)','muted-foreground':'var(--ink-2)',critical:'var(--critical)',high:'var(--high)',medium:'var(--medium)',low:'var(--low)',info:'var(--info)',ok:'var(--ok)'},
  fontFamily:{sans:['var(--font-sans)'],mono:['var(--font-mono)']},
  fontSize:{display:['var(--display)','1.0625'],h1:['var(--h1)','1.2143'],h2:['var(--h2)','1.4'],h3:['var(--h3)','1.5'],body:['var(--body)','1.6'],'body-sm':['var(--body-sm)','1.5385'],code:['var(--code)','1.5385'],label:['var(--label)','1.3333'],'figure-xl':['var(--figure-xl)','1.1']},
  spacing:{0:'0px',...Object.fromEntries([4,8,12,16,20,24,32,40,56,80].map(n=>[String(n),`var(--s${n})`]))},
  borderRadius:{6:'var(--r6)',10:'var(--r10)',16:'var(--r16)'},
  boxShadow:{1:'var(--shadow-1)',2:'var(--shadow-2)'}
 }
};
