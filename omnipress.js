/* Janardhan Vangala / SOS Realty Group. Listing facts come from the mock Trestle feed.
   Accounts, leads, favorites, searches, alerts, and assumable rows come from the database. */
(() => {
  'use strict';
  const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  /* Formatted text (task descriptions): bold, italic, underline, bullet and numbered lists (nested), line breaks.
     Stored as a small set of HTML tags; shown only after keeping those tags and dropping everything else. */
  const isRich=s=>/<(ul|ol|li|b|strong|i|em|u|br|div|p)\b[^>]*>/i.test(String(s||''));
  function richClean(html){const tpl=document.createElement('template');tpl.innerHTML=String(html||'');
    const MAP={B:'b',STRONG:'b',I:'i',EM:'i',U:'u',UL:'ul',OL:'ol',LI:'li',BR:'br',DIV:'div',P:'div'},DROP=/^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|EMBED|META|LINK|TITLE)$/;
    const walk=node=>{let out='';for(const n of node.childNodes){if(n.nodeType===3){out+=esc(n.nodeValue);continue;}if(n.nodeType!==1||DROP.test(n.tagName))continue;
      const tag=MAP[n.tagName];let inner=walk(n);
      if(!tag){const st=n.getAttribute('style')||'';if(/font-weight:\s*(bold|[6-9]00)/i.test(st))inner=`<b>${inner}</b>`;if(/font-style:\s*italic/i.test(st))inner=`<i>${inner}</i>`;if(/text-decoration[^;]*underline/i.test(st))inner=`<u>${inner}</u>`;out+=inner;}
      else if(tag==='br')out+='<br>';else out+=`<${tag}>${inner}</${tag}>`;}return out;};
    return walk(tpl.content).replace(/(<div>(<br>)?<\/div>|<br>)+$/,'').trim();}
  const richHTML=s=>isRich(s)?richClean(s):esc(String(s||'')).replace(/\n/g,'<br>');
  /* As plain text, for search, tooltips and spreadsheets: lists become "•" and "1." lines, indented by level. */
  const rtRoman=n=>{let r='';for(const [v,l] of [[10,'x'],[9,'ix'],[5,'v'],[4,'iv'],[1,'i']])while(n>=v){r+=l;n-=v;}return r;};
  const rtNum=(i,depth)=>[String(i),String.fromCharCode(96+((i-1)%26)+1),rtRoman(i)][depth%3];
  function richText(s){if(!isRich(s))return String(s||'');const tpl=document.createElement('template');tpl.innerHTML=richClean(s);const lines=[];let cur='';
    const flush=()=>{if(cur.trim())lines.push(cur.replace(/\s+$/,''));cur='';};
    const walk=(node,depth)=>{for(const n of node.childNodes){if(n.nodeType===3){cur+=n.nodeValue;continue;}const t=n.tagName;
      if(t==='BR'){flush();continue;}if(t==='DIV'){flush();walk(n,depth);flush();continue;}
      if(t==='UL'||t==='OL'){flush();let i=0;for(const li of n.children){if(li.tagName==='UL'||li.tagName==='OL'){walk({childNodes:[li]},depth+1);continue;}if(li.tagName!=='LI')continue;i++;cur='  '.repeat(depth)+(t==='OL'?rtNum(i,depth)+'. ':['• ','◦ ','▪ '][depth%3]);walk(li,depth+1);flush();}continue;}
      walk(n,depth);}};walk(tpl.content,0);flush();return lines.join('\n');}
  const usd=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Number(n)||0);
  const fav=()=>MockAPI.getFavorites();
  const communities=MockAPI.communities;
  const state={route:'search',params:{},filters:{},region:'Nevada',sort:'recommended',mapZoom:1,mapActive:null,localSearch:'',article:0};
  let root=null,viewer=null,returnFocus=null;
  const routes={
    'about-agent':['MEET YOUR AGENT','Janardhan Vangala','Your guide to Las Vegas Valley real estate and financing possibilities.'],
    'new-home-search':['NEW CONSTRUCTION','Search every new home in the Las Vegas Valley','Builder communities, floor plans and quick move-in homes from NewHomeSource Professional, with Janardhan as your agent.'],
    'new-construction':['NEW CONSTRUCTION','New construction homes in the Las Vegas Valley','Brand-new homes from the MLS, current builder deals and incentives, and an agent on your side at the sales office.'],
    rentals:['FOR INVESTORS','Turnkey rentals','Homes for sale with a tenant and lease already in place: monthly rent, rent per square foot, yields and when the lease ends.'],
    'multi-dwellings':['MULTI-FAMILY HOMES','Multi-family homes for sale','Duplexes, triplexes, fourplexes and houses with extra units from the Las Vegas REALTORS® MLS.'],
    'price-changes':['PRICE CHANGES','Price reductions and increases','Las Vegas Valley homes for sale whose price just changed: what they were listed at, what they cost now, and by how much.'],
    'assumable-deal':['ASSUMABLE LOANS','Assumable deal','The loan, and how assuming it compares with a new loan.'],
    'assumable-loans':['ASSUMABLE LOANS','Assumable properties','Every listing with an assumable loan: loan program, rate, remaining balance, down payment, rental rules and remaining term.'],
    assumable:['FINANCING EXPLAINED','Assumable homes','Understand how an existing FHA or VA loan may sometimes transfer to a qualified buyer.'],
    account:['YOUR SPACE','Sign in / sign up','Sign in to save homes, searches, and listing alerts.'],
    search:['SEARCH THE COLLECTION','Explore homes','Homes worth discovering, places worth calling your own.'],
    advanced:['PRECISION SEARCH','Find your perfect fit','All the filters you need to uncover the right kind of home.'],
    map:['THE LOCATION EDIT','Explore on the map','See illustrative homes and the neighborhoods that surround them.'],
    'open-houses':['YOUR NEXT OPEN DOOR','Open houses','Take a closer look at the places that could become yours.'],
    featured:['FEATURED LISTINGS','Featured listings','Homes for sale listed by Janardhan Vangala, SOS Realty Group.'],
    'new-listings':['FRESH ON THE MARKET','Just listed','The newest arrivals in our illustrative collection.'],
    sold:['RECENTLY SOLD','Stories of successful moves','Explore our illustrative collection of recent sales.'],
    valuation:['FOR HOMEOWNERS','What is your home worth?','Get started with a personal, thoughtful approach to pricing your home.'],
    'seller-guide':['YOUR NEXT MOVE','The art of selling','Make every detail of its presentation count.'],
    staging:['THE FINISHING TOUCH','Make space for possibility','Beautiful spaces start with an intentional point of view.'],
    'home-improvements':['A LITTLE GOES A LONG WAY','Improvements that matter','Prepare your home for its next chapter with a smarter plan.'],
    'buyer-guide':['THE BUYER’S EDIT','Buy with confidence','Knowledge, preparation, and the right guidance make all the difference.'],
    calculator:['MORTGAGE CALCULATOR','Mortgage payment calculator','Your estimated monthly payment, with taxes, insurance, HOA and mortgage insurance.'],
    'buydown-calculator':['MORTGAGE CALCULATOR','Temporary buydown calculator','Lower payments for the first years of the loan, and what the buydown costs.'],
    amortization:['MORTGAGE CALCULATOR','Amortization calculator','Interest, principal and balance for every payment, with extra payments.'],
    'amortization-buydown':['MORTGAGE CALCULATOR','Amortization with a temporary buydown','The full schedule when the first years are bought down.'],
    'prepaid-interest':['MORTGAGE CALCULATOR','Pre-paid interest calculator','The interest due at closing and your first payment date.'],
    'affordability-calculator':['MORTGAGE CALCULATOR','How much house can I afford?','The highest price that fits common lender limits for your income and debts.'],
    'cash-to-close':['MORTGAGE CALCULATOR','Cash to close calculator','Roughly how much cash you bring to closing.'],
    'fha-va-calculator':['MORTGAGE CALCULATOR','FHA and VA loan calculator','The payment with FHA mortgage insurance or the VA funding fee.'],
    'refinance-calculator':['MORTGAGE CALCULATOR','Refinance break-even calculator','Monthly savings and how long until the closing costs are paid back.'],
    'assumable-calculator':['MORTGAGE CALCULATOR','Assumable loan vs. new loan','Taking over a low-rate loan compared with a new loan.'],
    'rent-vs-buy':['MORTGAGE CALCULATOR','Rent vs. buy calculator','What renting and buying each cost over the years you stay.'],
    'dscr-calculator':['MORTGAGE CALCULATOR','Investor DSCR and cash flow','DSCR, cash flow, cap rate and cash-on-cash return for a rental.'],
    help:['HELP','How to use this site','Step-by-step guides with diagrams: finding homes, assumable loans, saved searches, alerts and your account.'],
    alerts:['STAY IN THE KNOW','Property email alerts','Save a search alert for homes that match your wish list.'],
    organizer:['YOUR PRIVATE COLLECTION','Saved homes & searches','Keep all your favorite properties and search ideas in one place.'],
    blog:['THE JOURNAL','The home edit','Ideas, stories, and perspectives on home and place.'],
    article:['FROM THE JOURNAL','Stories of living well','Thoughts to help you make your next move more meaningful.'],
    'property-detail':['THE HOME COLLECTION','Every detail matters','Explore your next possibility, one space at a time.'],
    admin:['ADMIN','Admin dashboard','Analytics, listings, leads and users.'],
    contact:['LET’S CONNECT','Tell us your story','Start a conversation about what comes next.']
  };
  const articles=[
    {title:'The art of finding the right neighborhood',category:'NEIGHBORHOODS',read:'5 MIN READ',body:['A home starts with the streets around it. Think about your favorite way to spend a Sunday, your daily rhythm, and the places that make ordinary days special.','Visit at different times. Walk the streets. Look beyond the listing photos and imagine how your routine will feel.','Our interactive community scenes are artistic previews meant to spark curiosity, not to replace an in-person visit or a real map.']},
    {title:'A more thoughtful approach to selling',category:'SELLING GUIDE',read:'7 MIN READ',body:['The most memorable homes make an impression before a visitor even walks through the door.','Start with light, simplicity, and intentional presentation. Then make sure your pricing strategy reflects what is happening in the local market.','An experienced professional can help evaluate repairs, disclosures, photography, and negotiating offers.']},
    {title:'Beautiful, functional homes for modern living',category:'DESIGN & LIVING',read:'4 MIN READ',body:['Beautiful living spaces balance personal expression with everyday practicality.','Choose furniture and finishes that allow rooms to breathe. An intuitive floorplan can be as meaningful as a striking facade.','When touring a home, consider what would feel good on a typical Tuesday—not only on special occasions.']},
    {title:'Welcome: Las Vegas Valley Real Estate with a World of Experience',category:'VALLEY NEWS',read:'NOV 1, 2026',body:['Welcome to the new home of Janardhan Vangala and SOS Realty Group online. This site brings together community guides, assumable homes and tools for buyers and sellers across the Las Vegas Valley.','Start with the community guides for Las Vegas, Henderson, North Las Vegas and Boulder City. Each one covers what daily life looks like, why buyers choose the area and answers to the questions people ask most.','If you are buying, use the home search, set up listing alerts and try the assumable loan estimator to see whether taking over a seller’s FHA or VA loan could lower your payment. If you are selling, request a free home valuation and Janardhan will send a clear price range based on recent nearby sales.','Have a question that is not covered here? Call (702) 215-1838 or send a message, and Janardhan will get back to you.']}
  ];
  const articleOrder=[3,0,1,2];
  const articleArt=['✳','◇','⌂','★'];
  const TYPES=['House','Townhome','Condo','Lots/Land','Multi-Unit Residential','Mobile Home','Rental'];
  const FEATURES=['Age Restricted','Basement','Fireplace','Garage','Golf Course','Horse Property','Primary Bedroom Downstairs','Distressed','Gated Community','Has RV Parking','Private Pool','Active Under Contract','No Pool','Has Elevator','Accessibility','Price Decrease','New Construction','One Story','Pool'];
  const VIEWS=['Mountain','Strip','Lake','Golf','City'];
  const PRICES=[60000,100000,200000,300000,400000,500000,600000,750000,1000000,1200000,1500000,2000000,3000000];
  const PAGE_SIZE=6;
  const findHome=id=>DataPorts.recallHome?.(id)||[...MockAPI.listings,...MockAPI.soldListings,...(state.market?.homes||[]),...(state.cityMarket?.homes||[])].find(x=>x.id===Number(id));
  const MARKET_PAGE=48;
  const PAGED_ROUTES=['search','advanced','map','sold','new-listings','open-houses','multi-dwellings','featured'];
  /* Multiple dwellings (duplex, triplex, fourplex, house plus units): their own menu and page, never mixed into the home search. */
  const onMulti=()=>state.route==='multi-dwellings';
  const marketStatus=()=>state.route==='sold'?'Sold':((state.filters||{}).status||'');
  const marketDays=()=>{const f=state.filters||{};return state.route==='new-listings'&&!f.days?'7':(f.days||'');};
  const marketOpen=()=>state.route==='open-houses'||!!(state.filters||{}).openOnly;
  /* "More filters" the MLS can apply on its side (size, lot, year, garage, stories, HOA, type). Sent with every live search. */
  const MARKET_MORE=['minSqft','maxSqft','minLot','maxLot','minYear','maxYear','garage','stories','hoa','type'];
  function marketMore(){const f=state.filters||{},o={};MARKET_MORE.forEach(k=>{if(f[k])o[k]=String(f[k]);});return o;}
  /* MLS numbers typed in the MLS # box (comma or space separated). */
  const mlsList=f=>String((f||{}).mls||'').split(/[\s,;]+/).map(x=>x.trim().replace(/^#/,'')).filter(x=>/^[A-Za-z0-9-]{1,20}$/.test(x)).slice(0,20);
  const marketKey=()=>{const f=state.filters||{};return JSON.stringify({area:state.mapArea?[state.mapArea.s,state.mapArea.w,state.mapArea.n,state.mapArea.e].join(','):'',route:state.route,mls:mlsList(f).join(','),open:marketOpen(),page:state.page||1,sort:state.sort||'',city:f.city||'',status:marketStatus(),minPrice:f.minPrice||'',maxPrice:f.maxPrice||'',minBeds:f.minBeds||'',minBaths:f.minBaths||'',days:marketDays(),...marketMore()});};
  function marketQuery(){const f=state.filters||{},page=state.page||1,q=new URLSearchParams({browse:'1',top:String(MARKET_PAGE),skip:String((page-1)*MARKET_PAGE)});
    const bag={city:f.city||'',status:marketStatus(),minPrice:f.minPrice||'',maxPrice:f.maxPrice||'',minBeds:f.minBeds||'',minBaths:f.minBaths||'',days:marketDays(),...marketMore()};
    Object.entries(bag).forEach(([k,v])=>{if(v)q.set(k,v);});const mls=mlsList(f);if(mls.length)q.set('listingId',mls.join(','));if(marketOpen()&&!onMulti())q.set('open','1');if(state.sort)q.set('sort',state.sort);if(onMulti())q.set('class','multi');if(state.route==='featured')q.set('mine','1');const a=mapArea();if(a)q.set('bbox',[a.s,a.w,a.n,a.e].join(','));return q;}
  /* "Search as I move the map" (Dec 26, 2026): after the visitor pans or zooms, the list shows only the homes in the map.
     The map keeps every pin. Picking another city, or Show all, goes back to the whole list. */
  function mapArea(){const a=state.mapArea;if(!a)return null;if(a.route!==state.route||a.city!==((state.filters||{}).city||'')){state.mapArea=null;state.mapView=null;return null;}return a;}
  async function ensureMarket(){if(!DataPorts.liveFeed)return;const key=marketKey();if(state.market&&state.market.key===key)return;const seq=state.marketSeq=(state.marketSeq||0)+1;
    let next={key,total:0,homes:[],error:true};
    try{const data=await fetch('/api/listings?'+marketQuery()).then(r=>r.json());if(seq!==state.marketSeq)return;if(data&&data.live)next={key,total:Number(data.total)||0,homes:DataPorts.homesFrom(data.properties,data.media,data.openHouses)};
      // City and building-type counts for this page's filters. The filter bar is redrawn when they change.
      if(onMulti()&&data&&data.live&&data.kinds){const meta={cities:data.cities||[],kinds:data.kinds};if(JSON.stringify(meta)!==JSON.stringify(state.multiMeta||null)){state.multiMeta=meta;state.barStale=true;}}}catch{if(seq!==state.marketSeq)return;}
    state.market=next;if(seq===state.marketSeq&&PAGED_ROUTES.includes(state.route))paint();}
  function parseQuery(q){const t=String(q||'').toLowerCase(),r={};let m;
    const money=s=>{let n=parseFloat(s.replace(/[$,\s]/g,''));if(/m/.test(s))n*=1e6;else if(/k/.test(s))n*=1e3;return Math.round(n);};
    if((m=t.match(/(\d)\s*\+?\s*-?\s*(?:bed|bd|br\b)/)))r.minBeds=m[1];
    if((m=t.match(/(\d)(?:\.\d)?\s*\+?\s*-?\s*(?:bath|ba\b)/)))r.minBaths=m[1];

    if((m=t.match(/(?:under|below|less than|up to|max(?:imum)?|<)\s*(\$?\s*[\d.,]+\s*[km]?)(?![\d.,]*\s*%)/)))r.maxPrice=money(m[1]);
    if((m=t.match(/(?:over|above|more than|at least|min(?:imum)?|from|>)\s*(\$?\s*[\d.,]+\s*[km]?)/)))r.minPrice=money(m[1]);
    communities.forEach(c=>{if(t.includes(c.name.toLowerCase()))r.city=c.name;});
    if(/condo/.test(t))r.type='Condo';else if(/townho/.test(t))r.type='Townhome';else if(/\b(land|lots?)\b/.test(t))r.type='Lots/Land';else if(/rental|for rent/.test(t))r.type='Rental';else if(/mobile/.test(t))r.type='Mobile Home';else if(/multi/.test(t))r.type='Multi-Unit Residential';else if(/\b(house|single[- ]family)\b/.test(t))r.type='House';
    let feats=FEATURES.filter(x=>t.includes(x.toLowerCase()));
    if(/no pool/.test(t))feats=feats.filter(x=>x!=='Pool');
    if(/(single|one)[- ]stor/.test(t))feats.push('One Story');
    if(/\brv\b/.test(t))feats.push('Has RV Parking');
    if(/gated/.test(t))feats.push('Gated Community');
    if(/golf/.test(t))feats.push('Golf Course');
    if(feats.length)r.features=[...new Set(feats)];
    if((m=t.match(/(\d)\s*-?\s*(?:car|garage)/)))r.garage=m[1];
    if((m=t.match(/(mountain|strip|lake|golf|city) views?/)))r.view=m[1][0].toUpperCase()+m[1].slice(1);

    if(/open house/.test(t))r.openOnly=true;
    if(/virtual tour/.test(t))r.tourOnly=true;
    if(/new listing|just listed|newest/.test(t))r.newOnly=true;
    if(/\bpending\b/.test(t))r.status='Pending';if(/\bsold\b/.test(t))r.status='Sold';
    return r;}
  const badges=h=>`<span class="studio-badges"><b class="st-${esc(String(h.status||'Active').toLowerCase())}">${esc(h.status||'Active')}</b>${h.virtualTour?'<b class="st-tour">▶ Virtual tour</b>':''}${h.openHouse?`<b class="st-open">Open house · ${esc(String(h.openHouse).replace('Demo ',''))}</b>`:''}${h.assumable?'<b class="st-assume">Assumable</b>':''}${h.assumable&&h.assumableVerified?`<b class="st-verified" title="${esc(DataPorts.verifiedDefinition())}">✓ Verified</b>`:''}</span>`;
  const optionCity=(selected='')=>`<option value="">Any city</option>${communities.map(c=>`<option value="${esc(c.name)}" ${c.name===selected?'selected':''}>${esc(c.name)}</option>`).join('')}`;
  const MENU={
    Buy:{routes:['search','advanced','map','featured','new-listings','assumable','open-houses','alerts','calculator','organizer','account','property-detail'],img:'lake-las-vegas.jpg',ctas:[['Search homes','search'],['Assumable homes','assumable'],['Get listing alerts','alerts'],['Mortgage calculator','calculator']]},
    'New Construction':{routes:['new-construction','new-home-search'],img:'henderson.jpg?v=2',ctas:[['Talk with Janardhan','contact'],['Search all homes','search'],['Assumable homes','assumable-loans']]},
    Investors:{routes:['rentals'],img:'las-vegas.jpg?v=2',ctas:[['Talk with Janardhan','contact'],['Assumable properties','assumable-loans'],['Mortgage calculator','calculator']]},
    'Multi-Family Homes':{routes:['multi-dwellings'],img:'las-vegas.jpg?v=2',ctas:[['Talk with Janardhan','contact'],['Turnkey rentals','rentals'],['Mortgage calculator','calculator']]},
    Assumable:{routes:['assumable-loans'],img:'boulder-city.jpg?v=2',ctas:[['How assumable loans work','assumable'],['Talk with Janardhan','contact'],['Search all homes','search']]},
    Sell:{routes:['valuation','sold','seller-guide','staging','home-improvements'],img:'henderson.jpg?v=2',ctas:[['Get my home value','valuation'],['See past sales','sold'],['Seller resources','seller-guide'],['Home staging','staging']]},
    About:{routes:['about-agent','buyer-guide','blog','article','contact','help'],img:'las-vegas.jpg?v=2',ctas:[['Talk with Janardhan','contact'],['Meet Janardhan','about-agent'],['Read the blog','blog'],['Buyer resources','buyer-guide']]}
  };
  const HERO_IMG={'new-home-search':'henderson.jpg?v=2','new-construction':'henderson.jpg?v=2','assumable-loans':'boulder-city.jpg?v=2','price-changes':'vegas-valley.jpg?v=3',map:'vegas-valley.jpg?v=3',assumable:'boulder-city.jpg?v=2',calculator:'boulder-city.jpg?v=2',alerts:'north-las-vegas.jpg?v=2',organizer:'north-las-vegas.jpg?v=2',account:'north-las-vegas.jpg?v=2','buyer-guide':'lake-las-vegas.jpg'};
  const menuFor=route=>Object.keys(MENU).find(k=>MENU[k].routes.includes(route))||'Buy';
  function heading(route,extra=''){
    const [eyebrow,title,desc]=routes[route]||routes.search,group=menuFor(route),meta=MENU[group];
    const ctas=meta.ctas.filter(([,go])=>go!==route).slice(0,3);
    return `<section class="studio-hero photo-hero ${extra?'compact':''}"><img class="photo-hero-img" src="assets/${HERO_IMG[route]||meta.img}" alt="" decoding="async"><div class="photo-hero-copy"><nav class="photo-hero-crumbs" aria-label="Breadcrumb"><button data-action="close">Home</button><span>/</span><button data-go="${meta.routes[0]}">${group}</button><span>/</span><b>${esc(title)}</b></nav><div class="studio-eyebrow">${eyebrow}</div><h1>${esc(title).replace(/ (\S+)$/,' <em>$1</em>')}</h1><p>${esc(desc)}</p><div class="photo-hero-actions">${ctas.map(([label,go],i)=>`<button class="${i?'ghost':'gold'}" data-go="${go}">${label}${i?'':' ↗'}</button>`).join('')}</div></div></section>`;
  }
  function markCurrent(route){const group=route&&route!=='admin'?menuFor(route):null;$$('#siteHeader .nav-dropdown').forEach(d=>d.classList.toggle('is-current',!!group&&d.querySelector('.nav-trigger')?.textContent.trim().startsWith(group)));}
  function reveal(){if(!root||matchMedia('(prefers-reduced-motion: reduce)').matches)return;const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}}),{root,rootMargin:'0px 0px -8% 0px'});$$('.studio-shell > *:not(.photo-hero):not(.cd-hero):not(.hf)',root).forEach((el,i)=>{el.classList.add('sr');el.style.setProperty('--sr-d',`${Math.min(i,3)*70}ms`);io.observe(el);});}
  const TODAY_RATE=6.75;
  const pmt=(bal,rate,years)=>{const r=rate/1200,n=years*12;return r?bal*r/(1-Math.pow(1+r,-n)):bal/n;};
  const loanOf=h=>{if(h.assumable&&h.loanBalance&&h.assumableRate!=null){const years=h.loanTermMonths?h.loanTermMonths/12:(h.yearsLeft||26),pay=pmt(h.loanBalance,h.assumableRate,years),today=pmt(h.loanBalance,TODAY_RATE,30),cash=h.downPayment!=null?Number(h.downPayment):h.price-h.loanBalance;return {assumable:true,rate:h.assumableRate,pay,today,cash};}
    const bal=h.price*.8;return {assumable:!!h.assumable,rate:h.assumableRate,pay:pmt(bal,TODAY_RATE,30),today:null,cash:h.downPayment!=null?Number(h.downPayment):h.price*.2};};
  const short=n=>n>=1e6?'$'+(n/1e6).toFixed(n>=1e7?0:2).replace(/\.?0+$/,'')+'M':'$'+Math.round(n/1000)+'K';
  /* Interest rates always show 3 decimals (6.500%). */
  const rate3=n=>n==null||n===''||Number.isNaN(Number(n))?'—':(+Number(n).toFixed(3))+'%';
  const pct=rate3;
  /* Buy pages are standard real estate searches: every home shows today's 30-year rate with 20% down, assumable or not. */
  const BUY_ROUTES=['search','advanced','map','new-listings','open-houses','sold'];
  const onBuy=()=>BUY_ROUTES.includes(state.route);
  const stdLoan=h=>({assumable:false,rate:TODAY_RATE,pay:pmt(Math.max(0,Number(h.price)||0)*0.8,TODAY_RATE,30),today:null,cash:Math.round((Number(h.price)||0)*0.2)});
  /* Listing page map: a real, zoomable map at the home's coordinates (Leaflet + OpenStreetMap, as on Map search). */
  const pdHasLL=h=>Array.isArray(h&&h.latlng)&&isFinite(Number(h.latlng[0]))&&isFinite(Number(h.latlng[1]))&&Number(h.latlng[0])!==0&&Math.abs(Number(h.latlng[0]))<=90;
  let pdMapObj=null;
  function pdMapInit(el){el.dataset.on='1';if(!window.L){el.innerHTML='<div class="hf-map-off">The map could not load. Check your connection and refresh.</div>';return;}
    try{pdMapObj?.remove();}catch{}
    const ll=[Number(el.dataset.lat),Number(el.dataset.lng)];
    const m=L.map(el,{center:ll,zoom:15,minZoom:9,maxZoom:19,scrollWheelZoom:false,zoomControl:true});pdMapObj=m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',maxZoom:19}).addTo(m);
    L.marker(ll,{icon:L.divIcon({className:'pd-ll-pin',html:'<span></span>',iconSize:[26,34],iconAnchor:[13,32]}),title:el.dataset.name,keyboard:false}).addTo(m).bindTooltip(esc(el.dataset.name),{direction:'top',offset:[0,-30]});
    // Mouse-wheel zoom only after a click on the map, so scrolling the page does not zoom it by accident.
    m.on('click focus',()=>m.scrollWheelZoom.enable());m.on('mouseout blur',()=>m.scrollWheelZoom.disable());
    setTimeout(()=>m.invalidateSize(),60);}
  /* Facts line on a card. Multiple dwellings lead with the building: type, units, size and price per unit. */
  const perUnit=h=>h.multi&&h.units&&h.price?`${short(h.price/h.units)}/unit`:'';
  const multiFacts=h=>[h.type,h.units?`${h.units} units`:'',Number(h.sqft)>0?`${Number(h.sqft).toLocaleString()} sqft`:'',perUnit(h)].filter(Boolean);
  const cardStats=h=>h.multi?multiFacts(h).filter(x=>x!==perUnit(h)).map(x=>`<span>${esc(x)}</span>`).join(''):[Number(h.beds)>0?h.beds+' bd':'',Number(h.baths)>0?h.baths+' ba':'',Number(h.sqft)>0?Number(h.sqft).toLocaleString()+' sqft':''].filter(Boolean).map(x=>`<span>${x}</span>`).join('');
  const cards=(ls,compact=false)=>ls.length?ls.map(h=>{
    const saved=fav().includes(h.id),L=onBuy()||(h.multi&&!h.assumable)?stdLoan(h):loanOf(h),sold=h.status==='Sold';
    return `<article class="hf-card ${L.assumable?'is-assumable':''}" data-hf="${h.id}"><button class="hf-card-img" data-property="${h.id}" aria-label="View ${esc(h.name)}"><img src="${esc(h.image)}" alt="Photo of ${esc(h.name)}" loading="lazy"><span class="hf-chips">${L.assumable?`<b class="hf-chip loan">${esc(h.loanType)}</b>`:''}<b class="hf-chip status st-${esc(String(h.status||'Active').toLowerCase())}"><i></i>${esc(h.status||'Active')}</b>${L.assumable?'<b class="hf-chip gold">Assumable</b>':''}${verifiedChip(h)}${h.newConstruction?`<b class="hf-chip new-build">New build${h.buildStatus&&h.buildStatus!=='Move-in ready'?' · '+esc(h.buildStatus.toLowerCase()):''}</b>`:''}${h.openHouse?`<b class="hf-chip open" title="Open house">Open · ${esc(String(h.openHouse).replace('Demo ',''))}</b>`:''}${h.virtualTour?'<b class="hf-chip">▶ Tour</b>':''}</span></button>
      <div class="hf-card-body"><div class="hf-price"><strong>${usd(h.price)}</strong>${L.assumable?`<span>${usd(L.cash)} equity gap</span>`:sold?`<span class="muted">Sold ${esc(h.soldDate||'')}</span>`:perUnit(h)?`<span class="muted">${perUnit(h)}</span>`:''}</div>
      ${/* Dec 26, 2026: regular homes show the standard card (price, facts, address) with a small estimated payment, like the
           big listing sites; only assumable homes keep the rate box, since their rate is the point. */''}
      ${sold?'':!L.assumable?`<p class="hf-est" title="Principal and interest at ${pct(TODAY_RATE)} for 30 years with 20% down; taxes, insurance and HOA not included">Est. <b>${usd(Math.round(L.pay))}/mo</b></p>`:`<div class="hf-terms"><div><small>${L.assumable?'RATE':'TODAY’S RATE'}</small><b class="${L.assumable?'hot':''}">${pct(L.rate)}</b>${L.assumable?`<s>${pct(TODAY_RATE)} today</s>`:'<em>new loan, 30 yr</em>'}</div><div><small>${L.assumable?'PAYMENT':'EST. PAYMENT'}</small><b>${usd(Math.round(L.pay))}<i>/mo</i></b>${L.assumable?`<s>${usd(Math.round(L.today))} today</s>`:'<em>with 20% down</em>'}</div></div>`}
      <div class="hf-actions"><button class="hf-icon ${saved?'active':''}" type="button" data-fave="${h.id}" aria-pressed="${saved}" aria-label="${saved?'Remove saved home':'Save home'}">${ICON.heart}</button><button class="hf-icon" type="button" data-action="share-home" data-id="${h.id}" aria-label="Share ${esc(h.name)}">${ICON.share}</button>${L.assumable?`<span class="hf-save-note">Save ${usd(Math.round(L.today-L.pay))}/mo</span>`:''}</div>
      <button class="hf-foot" data-property="${h.id}"><span class="hf-stats">${cardStats(h)}</span><span class="hf-addr">${esc(h.name)} · ${esc(h.subdivision||h.city)}, ${esc(h.city)}</span><i aria-hidden="true">↗</i></button>${h.office?`<p class="hf-office">Listed by ${esc(h.office)}</p>`:''}</div></article>`;
  }).join(''):`<div class="studio-empty"><span>◇</span><h3>No matching homes, just yet.</h3><p>Try a wider budget or another neighborhood.</p><button class="studio-btn secondary" data-action="clear-filters">Clear filters ↗</button></div>`;
  const field=(name,label,body)=>`<label class="studio-field">${label}${body.replace(/^<(input|select|textarea)/,`<$1 name="${name}"`)}</label>`;
  function filtersForm(advanced=false){const f=state.filters,feats=f.features||[];
    const sel=(k,v)=>String(f[k]??'')===String(v)?'selected':'';
    const opts=(k,list,fmt=v=>v)=>list.map(v=>`<option value="${esc(v)}" ${sel(k,v)}>${esc(fmt(v))}</option>`).join('');
    const priceList=k=>[...new Set([...PRICES,...(f[k]?[Number(f[k])]:[])])].sort((a,b)=>a-b);
    const num=(k,label,ph,step=1)=>field(k,label,`<input type="number" min="0" step="${step}" placeholder="${ph}" value="${esc(f[k]||'')}">`);
    const moreCount=['days','minSqft','maxSqft','minLot','maxLot','minYear','maxYear','garage','stories','hoa','view','subdivision','school'].filter(k=>f[k]).length+feats.length;
    return `<form id="studioSearchForm" class="studio-filters"><div class="studio-filter-top"><strong>✳ &nbsp; YOUR HOME SEARCH</strong><span>MOCK TRESTLE FEED · SWAP WHEN THE KEY IS CONNECTED</span></div>
     <label class="studio-smart"><span>DESCRIBE IT</span><input name="q" value="${esc(f.q||'')}" placeholder="Try: 4-bedroom homes under $550K in Henderson" aria-label="Describe the home you want in plain words"><button type="submit" class="studio-btn">Search ↗</button></label>
     <div class="studio-field-grid">
     ${field('city','COMMUNITY',`<select>${optionCity(f.city)}</select>`)}
     ${field('status','STATUS',`<select><option value="">Active &amp; pending</option>${opts('status',['Active','Pending','Sold'])}<option value="any" ${sel('status','any')}>Any status</option></select>`)}
     ${field('minPrice','MIN PRICE',`<select><option value="">No min</option>${opts('minPrice',priceList('minPrice'),usd)}</select>`)}
     ${field('maxPrice','MAX PRICE',`<select><option value="">No max</option>${opts('maxPrice',priceList('maxPrice'),usd)}</select>`)}
     ${field('minBeds','BEDS',`<select><option value="">Any beds</option>${opts('minBeds',[1,2,3,4,5],v=>v+'+ beds')}</select>`)}
     ${field('minBaths','BATHS',`<select><option value="">Any baths</option>${opts('minBaths',[1,2,3,4,5],v=>v+'+ baths')}</select>`)}
     ${field('type','PROPERTY TYPE',`<select><option value="">Any type</option>${opts('type',TYPES)}</select>`)}
     ${field('keyword','KEYWORDS',`<input placeholder="Style, feature, subdivision..." value="${esc(f.keyword||'')}">`)}
     </div>
     <details class="studio-more" ${advanced||moreCount?'open':''}><summary>More filters ${moreCount?`<b>${moreCount}</b>`:''}<span>Time on site, size, lot, year built, garage, HOA, views and property features</span></summary>
      <div class="studio-field-grid">
       ${field('days','TIME ON SITE',`<select><option value="">Any time</option>${[[1,'New today'],[3,'Last 3 days'],[7,'Last 7 days'],[14,'Last 14 days'],[30,'Last 30 days']].map(([v,l])=>`<option value="${v}" ${sel('days',v)}>${l}</option>`).join('')}</select>`)}
       ${num('minSqft','MIN SQ FT','e.g. 1500',100)}${num('maxSqft','MAX SQ FT','e.g. 4000',100)}
       ${num('minLot','MIN LOT (ACRES)','e.g. 0.15',.01)}${num('maxLot','MAX LOT (ACRES)','e.g. 1',.01)}
       ${num('minYear','YEAR BUILT FROM','e.g. 2005')}${num('maxYear','YEAR BUILT TO','e.g. 2026')}
       ${field('garage','GARAGE SPACES',`<select><option value="">Any</option>${opts('garage',[1,2,3,4],v=>v+'+ spaces')}</select>`)}
       ${field('stories','STORIES',`<select><option value="">Any</option><option value="1" ${sel('stories',1)}>Single story</option><option value="2" ${sel('stories',2)}>Two or more</option></select>`)}
       ${field('hoa','HAS HOA',`<select><option value="">Either</option><option value="yes" ${sel('hoa','yes')}>Yes</option><option value="no" ${sel('hoa','no')}>No HOA</option></select>`)}
       ${field('view','VIEWS',`<select><option value="">Any view</option>${opts('view',VIEWS,v=>v+' view')}</select>`)}
       ${field('subdivision','SUBDIVISION',`<input placeholder="e.g. Aliante" value="${esc(f.subdivision||'')}">`)}
       ${field('school','SCHOOLS',`<input placeholder="District or school name" value="${esc(f.school||'')}">`)}
      </div>
      <fieldset class="studio-feature-checks"><legend>Property features</legend>${FEATURES.map(x=>`<label><input type="checkbox" name="features" value="${esc(x)}" ${feats.includes(x)?'checked':''}> ${esc(x)}</label>`).join('')}</fieldset>
     </details>
     <div class="filter-aux"><div class="studio-checks"><label><input name="featuredOnly" type="checkbox" ${f.featuredOnly?'checked':''}> Featured</label><label><input name="openOnly" type="checkbox" ${f.openOnly?'checked':''}> Open houses</label><label><input name="tourOnly" type="checkbox" ${f.tourOnly?'checked':''}> Virtual tour</label><label><input name="newOnly" type="checkbox" ${f.newOnly?'checked':''}> Just listed</label></div><div class="studio-actions"><button class="studio-btn secondary" type="button" data-action="clear-filters">Clear</button><button class="studio-btn" type="submit">Find my homes ↗</button></div></div></form>`;
  }
  const sortOptions=()=>[['recommended','Recommended'],['payment','Lowest payment'],['featured','Featured'],['newest','Newest listed'],['price-asc','Price: low to high'],['price-desc','Price: high to low'],['size','Largest first'],['mls','Listing number'],['sold','Sold date']].map(([v,l])=>`<option value="${v}" ${state.sort===v?'selected':''}>${l}</option>`).join('');
  function resultsToolbar(count,view){return `<div class="studio-listing-toolbar"><span>${count} ${count===1?'HOME':'HOMES'} · MOCK TRESTLE</span><div class="studio-view-toggle" role="group" aria-label="Results view"><button data-go="search" class="${view==='list'?'active':''}" aria-pressed="${view==='list'}">▦ List</button><button data-go="map" class="${view==='map'?'active':''}" aria-pressed="${view==='map'}">⌖ Map</button></div><label> SORT BY <select id="studioSort">${sortOptions()}</select></label></div>`;}
  function pager(total){const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));if(pages<2)return '';const p=Math.min(state.page||1,pages);
    return `<nav class="studio-pager" aria-label="Results pages"><button data-page="${p-1}" ${p===1?'disabled':''} aria-label="Previous page">←</button>${Array.from({length:pages},(_,i)=>`<button data-page="${i+1}" class="${i+1===p?'active':''}" aria-current="${i+1===p?'page':'false'}">${i+1}</button>`).join('')}<button data-page="${p+1}" ${p===pages?'disabled':''} aria-label="Next page">→</button></nav>`;}
  function saveSearchBar(){return `<div class="studio-side-banner"><div><strong>See something you love?</strong><span>Save this search with your email, or get new matches as listing alerts.</span></div><form id="studioSaveSearchForm" class="studio-save-search"><input type="email" name="email" required placeholder="you@example.com" aria-label="Email for saved search"><button class="studio-btn secondary" type="submit">♡ Save search</button><button class="studio-btn" type="button" data-go="alerts">Create listing alert ↗</button></form></div>`;}
  /* Every city in the MLS data, busiest first, from the listing feed (Dec 25, 2026: no longer limited to 4 cities).
     Before the feed answers, the community guides are used. */
  function feedCities(){const c=window.DataPorts&&DataPorts.feedCities;return c&&c.length?c:communities.map(x=>({city:x.name,count:null}));}
  function feedCityOpts(cur,label){const list=feedCities();const all=cur&&!list.some(c=>c.city===cur)?[{city:cur,count:null},...list]:list;return all.map(c=>`<option value="${esc(c.city)}" ${c.city===cur?'selected':''}>${esc(label(c))}</option>`).join('');}
  /* Older iPhones without CSS :has(): mark the filter bar while one of its panels is open, so it stops clipping it. */
  document.addEventListener('toggle',e=>{const d=e.target;if(!(d instanceof HTMLElement)||!d.classList.contains('hf-pop'))return;const bar=d.closest('.hf-bar');if(bar)bar.classList.toggle('pop-open',!!bar.querySelector('.hf-pop[open]'));},true);
  window.addEventListener('sos-cities',()=>{try{if(document.querySelector('.hf-loc select[name=city],#studioOverlay select[name=city]'))paint();}catch{}});
  function searchView(route){
    let filter={...state.filters};if(route==='open-houses')filter.openOnly=true;if(route==='featured')filter.featuredOnly=true;if(route==='new-listings')filter.newOnly=true;if(route==='sold')filter={status:'Sold'};
    const all=filterResults(filter),pages=Math.max(1,Math.ceil(all.length/PAGE_SIZE)),page=Math.min(state.page||1,pages),ls=all.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);
    const isSearch=['search','advanced'].includes(route);
    return `${heading(route)}${isSearch?filtersForm(route==='advanced'):''}
    ${!isSearch?`<div class="studio-pillbar"><button data-go="search">All homes ↗</button><button data-go="advanced">Advanced filters ↗</button><button data-go="map">Map explorer ↗</button>${route!=='sold'?'<button data-go="sold">Past sales ↗</button>':'<button data-go="valuation">What’s my home worth? ↗</button>'}</div>`:''}
    ${resultsToolbar(all.length,'list')}
    <div class="studio-listing-grid">${cards(ls)}</div>${pager(all.length)}${route==='sold'?'':saveSearchBar()}<p class="studio-disclaimer">${route==='sold'?(DataPorts.liveFeed?'Sold records come from the Trestle feed.':'Sold records come from the sample Trestle feed. They are not actual transaction records.'):(DataPorts.liveFeed?'Prices and photos come from the live Trestle feed. Assumable rates and balances come from the database.':'Prices, photos, and open-house times come from the sample Trestle feed. Assumable rates and balances come from the database.')}</p>`;
  }
  function sortHomes(a,b){switch(state.sort){case 'price-asc':return a.price-b.price;case 'price-desc':return b.price-a.price;case 'size':return b.sqft-a.sqft;case 'newest':return (a.daysOnSite||0)-(b.daysOnSite||0);case 'mls':return String(a.reference).localeCompare(String(b.reference));case 'sold':return String(b.soldDate||'').localeCompare(String(a.soldDate||''));case 'payment':return stdLoan(a).pay-stdLoan(b).pay;case 'featured':return (b.featured-a.featured)||a.id-b.id;default:return (Number(!!b.assumable)-Number(!!a.assumable))||((a.assumableRate||9)-(b.assumableRate||9))||(b.featured-a.featured)||a.id-b.id;}}
  function filterResults(f={}){
    const st=f.status||'',kw=String(f.keyword||'').toLowerCase(),feats=f.features||[],has=(v,s)=>String(v||'').toLowerCase().includes(String(s).toLowerCase());
    const pool=st==='Sold'?MockAPI.soldListings:st==='any'?[...MockAPI.listings,...MockAPI.soldListings]:MockAPI.listings.filter(h=>!st||h.status===st);
    const mls=mlsList(f);
    return pool.filter(h=>!!h.multi===onMulti()&&(!mls.length||mls.includes(String(h.reference||''))||mls.includes(String(h.mlsNumber||''))||mls.includes(String(h.listingId||'')))&&(mls.length||!f.city||h.city===f.city)&&(!kw||has([h.name,h.city,h.description,h.subdivision,h.type,(h.features||[]).join(' '),(h.views||[]).join(' ')].join(' '),kw))
      &&(!f.minPrice||h.price>=Number(f.minPrice))&&(!f.maxPrice||h.price<=Number(f.maxPrice))&&(!f.minBeds||h.beds>=Number(f.minBeds))&&(!f.minBaths||h.baths>=Number(f.minBaths))
      &&(!f.minSqft||h.sqft>=Number(f.minSqft))&&(!f.maxSqft||h.sqft<=Number(f.maxSqft))&&(!f.minLot||h.lot>=Number(f.minLot))&&(!f.maxLot||h.lot<=Number(f.maxLot))
      &&(!f.minYear||h.year>=Number(f.minYear))&&(!f.maxYear||h.year<=Number(f.maxYear))&&(!f.garage||h.garage>=Number(f.garage))&&(!f.stories||(Number(f.stories)===1?h.stories===1:h.stories>=2))
      &&(!f.hoa||(f.hoa==='yes'?h.hoa>0:!h.hoa))&&(!f.view||(h.views||[]).includes(f.view))&&(!f.subdivision||has(h.subdivision,f.subdivision))&&(!f.school||has(h.school,f.school))
      &&(!f.days||(h.daysOnSite!=null&&h.daysOnSite<=Number(f.days)))&&(!f.type||h.type===f.type)&&feats.every(x=>(h.features||[]).includes(x))
      &&(!f.maxPayment||stdLoan(h).pay<=Number(f.maxPayment))
      &&(!f.openOnly||h.openHouse)&&(!f.newOnly||h.newListing)&&(!f.featuredOnly||h.featured)&&(!f.tourOnly||h.virtualTour)).sort(sortHomes);
  }
  function filterBar(advanced=false){const f=state.filters,feats=f.features||[];
    const sel=(k,v)=>String(f[k]??'')===String(v)?'selected':'',chk=(k,v)=>String(f[k]??'')===String(v)?'checked':'';
    const opts=(k,list,fmt=v=>v)=>list.map(v=>`<option value="${esc(v)}" ${sel(k,v)}>${esc(fmt(v))}</option>`).join('');
    const radios=(k,list)=>`<div class="hf-seg">${list.map(([v,l])=>`<label><input class="hf-auto" type="radio" name="${k}" value="${esc(v)}" ${chk(k,v)}><span>${esc(l)}</span></label>`).join('')}</div>`;
    const priceList=k=>[...new Set([...PRICES,...(f[k]?[Number(f[k])]:[])])].sort((a,b)=>a-b);
    const num=(k,label,ph,step=1)=>field(k,label,`<input type="number" min="0" step="${step}" placeholder="${ph}" value="${esc(f[k]||'')}">`);
    const pop=(keys,label,value,body,cls='')=>`<details class="hf-pop ${cls}" ${advanced&&cls.includes('more')?'open':''}><summary class="hf-pill ${value?'on':''}">${esc(value||label)} <span aria-hidden="true">⌄</span></summary><div class="hf-panel"><strong class="hf-panel-title">${esc(label)}</strong>${body}<div class="hf-panel-foot"><button type="button" class="hf-reset" data-action="clear-pop" data-keys="${keys}">Reset</button><button type="submit" class="hf-apply">Show homes</button></div></div></details>`;
    const assumOn=!!(f.assumableOnly||f.loanType);
    const loanLabel=f.loanType==='any'?'Any assumable loan':f.loanType?`${f.loanType} assumable`:'';
    const payLabel=f.maxPayment?`Up to ${usd(f.maxPayment)}/mo`:f.maxPrice||f.minPrice?`${f.minPrice?short(+f.minPrice):'$0'} – ${f.maxPrice?short(+f.maxPrice):'Any'}`:'';
    const bbLabel=f.minBeds||f.minBaths?`${f.minBeds?f.minBeds+'+ bd':''}${f.minBeds&&f.minBaths?' · ':''}${f.minBaths?f.minBaths+'+ ba':''}`:'';
    const moreCount=['q','status','type','keyword','days','minSqft','maxSqft','minLot','maxLot','minYear','maxYear','garage','stories','hoa','view','subdivision','school','featuredOnly','openOnly','tourOnly','newOnly'].filter(k=>f[k]).length+feats.length;
    const cityLabel=c=>`${c.city}, ${c.state||'NV'}${c.count!=null?` (about ${c.count.toLocaleString()})`:''}`,mpick=(k,list,cur)=>(cur&&!list.some(x=>x[k]===cur)?[{[k]:cur},...list]:list);
    const multiCities=()=>mpick('city',state.multiMeta?.cities||[],f.city).map(c=>`<option value="${esc(c.city)}" ${c.city===f.city?'selected':''}>${esc(cityLabel(c))}</option>`).join('');
    /* Multiple dwellings: only the filters that fit a building. The building types come from what is in the MLS now. */
    if(onMulti()){const soldish=f.status==='Sold'||f.status==='any',more=['status','days','minSqft','maxSqft','minYear','maxYear'].filter(k=>f[k]).length;
      return `<form id="studioSearchForm" class="hf-bar" aria-label="Multi-family home filters">
      <label class="hf-loc"><span aria-hidden="true">⌖</span><select name="city" class="hf-auto" aria-label="Location"><option value="">All areas</option>${multiCities()}</select><label class="hf-mls"><span class="sr-only">MLS number</span><input name="mls" value="${esc(f.mls||'')}" placeholder="MLS #" inputmode="numeric" autocomplete="off" title="One or more MLS numbers, separated by commas. Press Enter to search."></label></label>
      ${soldish?'':pop('type','Building type',f.type||'',radios('type',[['','Any'],...mpick('kind',state.multiMeta?.kinds||[],f.type).map(k=>[k.kind,k.kind+(k.count!=null?` (${k.count})`:'')])]))}
      ${pop('minPrice,maxPrice','Price',f.maxPrice||f.minPrice?`${f.minPrice?short(+f.minPrice):'$0'} – ${f.maxPrice?short(+f.maxPrice):'Any'}`:'',`<div class="hf-two">${field('minPrice','MIN PRICE',`<select class="hf-auto"><option value="">No min</option>${opts('minPrice',priceList('minPrice'),usd)}</select>`)}${field('maxPrice','MAX PRICE',`<select class="hf-auto"><option value="">No max</option>${opts('maxPrice',priceList('maxPrice'),usd)}</select>`)}</div>`)}
      ${pop('status,days,minSqft,maxSqft,minYear,maxYear','More filters',more?`More filters · ${more}`:'',`<div class="hf-more-grid">
        ${field('status','STATUS',`<select><option value="">For sale</option>${opts('status',['Active','Pending','Sold'])}<option value="any" ${sel('status','any')}>Any status</option></select>`)}
        ${field('days','TIME ON SITE',`<select><option value="">Any time</option>${[[1,'New today'],[3,'Last 3 days'],[7,'Last 7 days'],[14,'Last 14 days'],[30,'Last 30 days']].map(([v,l])=>`<option value="${v}" ${sel('days',v)}>${l}</option>`).join('')}</select>`)}
        ${num('minSqft','MIN SQ FT','2000',100)}${num('maxSqft','MAX SQ FT','6000',100)}${num('minYear','BUILT FROM','1980')}${num('maxYear','BUILT TO','2026')}</div>`,'more')}
    </form>`;}
    return `<form id="studioSearchForm" class="hf-bar" aria-label="Search filters">
      <label class="hf-loc"><span aria-hidden="true">⌖</span><select name="city" class="hf-auto" aria-label="Location"><option value="">All areas</option>${feedCityOpts(f.city,cityLabel)}</select><label class="hf-mls"><span class="sr-only">MLS number</span><input name="mls" value="${esc(f.mls||'')}" placeholder="MLS #" inputmode="numeric" autocomplete="off" title="One or more MLS numbers, separated by commas. Press Enter to search."></label></label>
      ${pop('minPrice,maxPrice,maxPayment','Payment & price',payLabel,`<div class="hf-two">${field('minPrice','MIN PRICE',`<select class="hf-auto"><option value="">No min</option>${opts('minPrice',priceList('minPrice'),usd)}</select>`)}${field('maxPrice','MAX PRICE',`<select class="hf-auto"><option value="">No max</option>${opts('maxPrice',priceList('maxPrice'),usd)}</select>`)}</div><span class="hf-sub">Max monthly payment (principal &amp; interest)</span>`+radios('maxPayment',[['','Any'],['2500','$2,500'],['3000','$3,000'],['3500','$3,500'],['4500','$4,500'],['6000','$6,000']]),'')}
      ${pop('minBeds,minBaths','Beds & baths',bbLabel,'<span class="hf-sub">Bedrooms</span>'+radios('minBeds',[['','Any'],['2','2+'],['3','3+'],['4','4+'],['5','5+']])+'<span class="hf-sub">Bathrooms</span>'+radios('minBaths',[['','Any'],['2','2+'],['3','3+'],['4','4+']]))}
      ${pop('q,status,type,keyword,days,minSqft,maxSqft,minLot,maxLot,minYear,maxYear,garage,stories,hoa,view,subdivision,school,featuredOnly,openOnly,tourOnly,newOnly,features','More filters',moreCount?`More filters · ${moreCount}`:'',`
        <label class="studio-smart hf-smart"><span>DESCRIBE IT</span><input name="q" value="${esc(f.q||'')}" placeholder="Try: 4-bedroom with a pool under $700K in Henderson" aria-label="Describe the home you want in plain words"></label>
        <div class="hf-more-grid">
        ${field('status','STATUS',`<select><option value="">Active &amp; pending</option>${opts('status',['Active','Pending','Sold'])}<option value="any" ${sel('status','any')}>Any status</option></select>`)}
        ${field('type','PROPERTY TYPE',`<select><option value="">Any type</option>${opts('type',TYPES)}</select>`)}
        ${field('keyword','KEYWORDS',`<input placeholder="Style, feature, subdivision..." value="${esc(f.keyword||'')}">`)}
        ${field('days','TIME ON SITE',`<select><option value="">Any time</option>${[[1,'New today'],[3,'Last 3 days'],[7,'Last 7 days'],[14,'Last 14 days'],[30,'Last 30 days']].map(([v,l])=>`<option value="${v}" ${sel('days',v)}>${l}</option>`).join('')}</select>`)}
        ${num('minSqft','MIN SQ FT','1500',100)}${num('maxSqft','MAX SQ FT','4000',100)}${num('minLot','MIN LOT (AC)','0.15',.01)}${num('maxLot','MAX LOT (AC)','1',.01)}${num('minYear','BUILT FROM','2005')}${num('maxYear','BUILT TO','2026')}
        ${field('garage','GARAGE',`<select><option value="">Any</option>${opts('garage',[1,2,3,4],v=>v+'+ spaces')}</select>`)}
        ${field('stories','STORIES',`<select><option value="">Any</option><option value="1" ${sel('stories',1)}>Single story</option><option value="2" ${sel('stories',2)}>Two or more</option></select>`)}
        ${field('hoa','HOA',`<select><option value="">Either</option><option value="yes" ${sel('hoa','yes')}>Has HOA</option><option value="no" ${sel('hoa','no')}>No HOA</option></select>`)}
        ${field('view','VIEWS',`<select><option value="">Any view</option>${opts('view',VIEWS,v=>v+' view')}</select>`)}
        ${field('subdivision','SUBDIVISION',`<input placeholder="e.g. Aliante" value="${esc(f.subdivision||'')}">`)}
        ${field('school','SCHOOLS',`<input placeholder="District or school" value="${esc(f.school||'')}">`)}
        </div>
        <div class="hf-toggles"><label><input name="featuredOnly" type="checkbox" ${f.featuredOnly?'checked':''}> Featured</label><label><input name="openOnly" type="checkbox" ${f.openOnly?'checked':''}> Open houses</label><label><input name="tourOnly" type="checkbox" ${f.tourOnly?'checked':''}> Virtual tour</label><label><input name="newOnly" type="checkbox" ${f.newOnly?'checked':''}> Just listed</label></div>
        <fieldset class="studio-feature-checks hf-feats"><legend>Property features</legend>${FEATURES.map(x=>`<label><input type="checkbox" name="features" value="${esc(x)}" ${feats.includes(x)?'checked':''}> ${esc(x)}</label>`).join('')}</fieldset>`,'more')}
      <button type="button" class="hf-save" data-action="save-search">🔔 Save search</button>
    </form>`;
  }
  /* "Page [ 12 ] of 259  Go" plus first / last buttons, shared by the long page bars. */
  function pageJump(p,pages,attr){const n=pages.toLocaleString();
    return `<form class="pager-jump" data-pager-attr="${attr}" data-max="${pages}" novalidate><label>Page <input name="pg" type="number" inputmode="numeric" min="1" max="${pages}" value="${p}" aria-label="Page number, 1 to ${n}" style="width:${Math.max(3,String(pages).length+2)}ch"> of ${n}</label><button type="submit">Go</button></form>`;}
  const pgFirst=(p,attr)=>`<button type="button" data-${attr}="1" ${p===1?'disabled':''} aria-label="First page">«</button>`;
  const pgLast=(p,pages,attr)=>`<button type="button" data-${attr}="${pages}" ${p===pages?'disabled':''} aria-label="Last page">»</button>`;
  function marketPager(total){const pages=Math.max(1,Math.ceil(total/MARKET_PAGE));if(pages<2)return '';const p=Math.min(state.page||1,pages);
    return `<nav class="studio-pager" aria-label="Results pages">${pgFirst(p,'page')}<button data-page="${p-1}" ${p===1?'disabled':''} aria-label="Previous page">←</button>${pageJump(p,pages,'page')}<button data-page="${p+1}" ${p===pages?'disabled':''} aria-label="Next page">→</button>${pgLast(p,pages,'page')}</nav>`;}
  function finderView(route){
    const f=state.filters,waiting=!!DataPorts.feedPending&&!DataPorts.liveFeed,live=!!DataPorts.liveFeed||waiting,ready=!!DataPorts.liveFeed&&state.market&&state.market.key===marketKey();
    const all=live?(ready?state.market.homes:[]):filterResults(f),assum=all.filter(h=>h.assumable),minRate=assum.length?Math.min(...assum.map(h=>h.assumableRate)):null;
    const total=live?(ready?state.market.total:null):all.length,multi=route==='multi-dwellings',place=f.city?`${f.city}, ${(feedCities().find(c=>c.city===f.city)||{}).state||'NV'}`:multi?'the Las Vegas MLS':'the Las Vegas Valley',assumMode=false;
    const one=multi?'property':'home',many=multi?'properties':'homes';
    const shown=live&&ready?all.filter(h=>(!f.keyword||`${h.name} ${h.city} ${h.description||''} ${h.subdivision||''}`.toLowerCase().includes(String(f.keyword).toLowerCase()))):all;
    const saleWord=route==='sold'||(multi&&f.status==='Sold')?'sold':marketOpen()?'with an upcoming open house':'for sale';
    const countText=live?(total==null?`Loading ${many} from Trestle…`:`${Number(total).toLocaleString()} ${total===1?one:many} ${saleWord}`):`${all.length} ${all.length===1?one:many}`;
    const mapLabel=live?(mapShowsAll()?(state.pins&&state.pins.key===pinKey()?(state.pins.done?`${(state.pins.homes||[]).length.toLocaleString()} homes on the map`:`Loading the map…`):'Loading the map…'):`${shown.length} on this page`):`${all.length} ${all.length===1?'home':'homes'} on the map`;
    return `<section class="hf" aria-label="Home search with map">${filterBar(route==='advanced')}<div class="hf-split"><div class="hf-map-col"><div id="hfMap" class="hf-map" role="region" aria-label="Map of homes"></div><div class="hf-map-ui"><span class="hf-count"><i></i><b id="hfMapCount">${mapLabel}</b></span><button type="button" data-action="fit-map">⤢ Fit to results</button></div></div>
      <div class="hf-results"><div class="hf-results-head"><div><h1>${state.route==='featured'?'Featured listings':multi?'Multi-family homes':assumMode?'Assumable homes':'Homes'} ${saleWord} <span>in ${esc(place)}</span></h1><p><b>${countText}</b>${mapArea()?` <span class="hf-area-chip">in this map area · <button type="button" data-action="map-area-clear">Show all</button></span>`:''}${live&&ready?` · page ${state.page||1}`:''}${assum.length?` · <b>${assum.length}</b> on this page with an assumable loan`:''}${minRate!=null?` · rates from <b class="hot">${pct(minRate)}</b> vs <s>${pct(TODAY_RATE)}</s> today`:''}</p></div><div class="hf-head-tools"><label class="hf-sort"><span aria-hidden="true">⇅</span><select id="studioSort" aria-label="Sort homes">${sortOptions()}</select></label>${multi?'<button type="button" class="hf-guide" data-go="rentals">Turnkey rentals ↗</button>':`<button type="button" class="hf-guide" data-go="assumable">${esc(f.city||'Las Vegas')} assumption guide ↗</button>`}</div></div>
      ${state.market&&state.market.error&&ready?'<p class="adm-empty">The listing feed could not be loaded. <button type="button" class="adm-link" data-action="market-retry">Try again</button></p>':''}
      ${!assumMode&&assum.length?`<button type="button" class="hf-banner" data-action="only-assumable"><b>★ Keep the seller’s low rate.</b> <span>Show the assumable homes on this page ↗</span></button>`:''}
      <div class="hf-grid">${total==null?loadingBox(`Loading ${many}…`):multi&&state.market&&state.market.error&&ready?'':cards(shown)}</div>${live&&ready?marketPager(total):''}${multi?'':saveSearchBar()}<p class="studio-disclaimer">${live?(mapShowsAll()?'Prices and photos come from the live Trestle feed. The list is paged. The map shows every home that matches, not only this page.':'Prices and photos come from the live Trestle feed. Sold results stay paged, and the map shows the homes on this page.'):'Home facts come from the sample Trestle feed. Map pins mark approximate neighborhoods, not addresses.'} Assumable rates, balances, and payments come from Assumable Data. Payments show principal and interest only. Every assumption needs servicer approval.</p></div></div></section>`;
  }
  function swapFinderResults(html){const cur=root?.querySelector('.hf-results');if(!cur)return false;const wrap=document.createElement('div');wrap.innerHTML=html;const next=wrap.querySelector('.hf-results');if(!next)return false;cur.replaceWith(next);return true;}
  let lmap=null,markers={},pinLayer=null,pinsFitted=null,pinCanvas=null,pinHot=null;
  const pinKey=()=>{const f=state.filters||{};return JSON.stringify({route:state.route,mls:mlsList(f).join(','),open:marketOpen(),city:f.city||'',status:marketStatus(),minPrice:f.minPrice||'',maxPrice:f.maxPrice||'',minBeds:f.minBeds||'',minBaths:f.minBaths||'',days:marketDays(),...marketMore()});};
  const mapShowsAll=()=>{const s=marketStatus();return !!DataPorts.liveFeed&&s!=='Sold'&&s!=='any';};
  /* Dec 25, 2026: the whole MLS area (all of Nevada and the edges of Utah, Arizona and California), not only the Las Vegas
   Valley: Pahrump, Laughlin, Mesquite, Ely… were left off the map. Still drops the few listings the MLS geocoded wrongly. */
const hasPoint=h=>{if(!h||!h.latlng)return false;const lat=Number(h.latlng[0]),lng=Number(h.latlng[1]);return lat>34.4&&lat<42.1&&lng<-112.4&&lng>-120.1;};
  function pinQuery(skip){const q=marketQuery();q.delete('skip');q.delete('bbox');q.set('pins','1');q.set('top','1000');q.set('skip',String(skip));return q;}
  function mapHomesNow(){if(mapShowsAll()&&state.pins&&state.pins.key===pinKey())return state.pins.homes||[];if(DataPorts.liveFeed&&state.market&&state.market.key===marketKey())return state.market.homes||[];return filterResults(state.filters);}
  function setMapCount(){const label=$('#hfMapCount');if(!label)return;const homes=mapHomesNow().filter(hasPoint);if(!DataPorts.liveFeed){label.textContent=`${homes.length} ${homes.length===1?'home':'homes'} on the map`;return;}if(mapShowsAll()){const pins=state.pins&&state.pins.key===pinKey()?state.pins:null;label.textContent=pins&&!pins.done?`Loading the map… ${homes.length.toLocaleString()} of ${Number(pins.total||0).toLocaleString()}`:`${homes.length.toLocaleString()} ${homes.length===1?'home':'homes'} on the map`+(()=>{const all=(pins?pins.homes:mapHomesNow()).length,miss=all-homes.length;return miss>0?` · ${miss.toLocaleString()} without a map location`:'';})();label.title='Homes the MLS has no valid map location for are listed but not pinned.';return;}label.textContent=`${homes.length} on this page`;}
  async function ensurePins(){if(!mapShowsAll()||!PAGED_ROUTES.includes(state.route))return;const key=pinKey();if(state.pins&&state.pins.key===key&&(state.pins.done||state.pins.loading))return;const seq=state.pinSeq=(state.pinSeq||0)+1;const gen=(state.pinGen||0)+1;state.pinGen=gen;const homes=[];state.pins={key,homes,total:null,done:false,loading:true,gen};let skip=0,total=Infinity;
    while(skip<total){let data=null;try{data=await fetch('/api/listings?'+pinQuery(skip)).then(r=>r.json());}catch{data=null;}if(seq!==state.pinSeq)return;if(!data||!data.live){state.pins={key,homes,total:homes.length,done:true,loading:false,error:true,gen};break;}total=Number(data.total)||homes.length;homes.push(...DataPorts.homesFrom(data.properties,[],data.openHouses));const n=(data.properties||[]).length;state.pins={key,homes,total,done:false,loading:true,gen};if(lmap&&$('#hfMap'))drawPins();if(!n)break;skip+=n;}
    if(seq!==state.pinSeq)return;state.pins={key,homes,total:Number.isFinite(total)?total:homes.length,done:true,loading:false,error:!!(state.pins&&state.pins.error),gen};if(lmap&&$('#hfMap'))drawPins();}
  function hot(id,scroll){$$('.hf-card.is-hot',root).forEach(c=>c.classList.remove('is-hot'));Object.values(markers).forEach(m=>m.getElement()?.classList.remove('is-hot'));const c=root?.querySelector(`.hf-card[data-hf="${id}"]`);if(c){c.classList.add('is-hot');if(scroll)c.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}const m=markers[id];if(m){m.getElement()?.classList.add('is-hot');m.setZIndexOffset?.(1000);}pinHot=id;pinCanvas?.setHot(id);}
  /* QA issue CHR-07 (Dec 28, 2026): a map with no size yet (narrow screens, hidden panel) would fit to the whole world: wait for its size. */
  function fitMap(){if(!lmap||!lmap._loaded)return;const sz=lmap.getSize();if(!sz.x||!sz.y){setTimeout(()=>{if(lmap){lmap.invalidateSize();if(lmap.getSize().x)fitMap();}},250);return;}const homes=mapHomesNow().filter(hasPoint);const pts=homes.map(h=>L.latLng(Number(h.latlng[0]),Number(h.latlng[1]))).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng));
    if(!pts.length){lmap.setView([36.12,-115.1],10);return;}
    const lats=pts.map(p=>p.lat).sort((a,b)=>a-b),lngs=pts.map(p=>p.lng).sort((a,b)=>a-b);
    const at=(arr,p)=>arr[Math.min(arr.length-1,Math.max(0,Math.round((arr.length-1)*p)))];
    const bounds=pts.length>40?L.latLngBounds([at(lats,.02),at(lngs,.02)],[at(lats,.98),at(lngs,.98)]):L.latLngBounds(pts);
    lmap._fitting=true;try{lmap.fitBounds(bounds.pad(.08),{maxZoom:12,animate:false});}catch{lmap.setView([36.12,-115.1],11);}lmap._fitting=false;}
  function pinPopup(h){const l=loanOf(h);const photo=h.image?`<img src="${esc(h.image)}" alt="">`:'';
    return `<button class="hf-mini" data-property="${h.id}">${photo}<span><b>${usd(h.price)}</b><small>${h.multi?esc(multiFacts(h).join(' · ')):`${h.beds||'—'} bd · ${h.baths||'—'} ba${h.sqft?` · ${Number(h.sqft).toLocaleString()} sqft`:''}`}</small><small>${esc(h.address||h.name||'')}</small><small>${esc(h.city||'')}</small>${l.assumable?`<em>${esc(h.loanType||'Assumable')} ${pct(l.rate)} · ${usd(Math.round(l.pay))}/mo</em>`:''}</span></button>`;}
  function markerFor(h,full){const l=loanOf(h);const title=h.address||h.name||'Home';
    const m=full?L.marker(h.latlng,{icon:L.divIcon({className:'hf-dot'+(l.assumable?' is-assumable':''),html:'',iconSize:[12,12],iconAnchor:[6,6]}),title,riseOnHover:true}):L.marker(h.latlng,{icon:L.divIcon({className:'hf-pin-wrap',html:l.assumable?`<span class="hf-pin hot"><b>${usd(Math.round(l.pay))}/mo</b><i>${pct(l.rate)}</i></span>`:`<span class="hf-pin">${short(h.price)}</span>`,iconSize:null}),title,riseOnHover:true});
    m.bindPopup(pinPopup(h),{closeButton:false,offset:[0,full?-6:-30],maxWidth:300,minWidth:220});
    m.on('click',()=>hot(h.id,true));return m;}
  function openPinHome(h){if(!lmap||!h)return;hot(h.id,true);L.popup({closeButton:false,offset:[0,-8],maxWidth:300,minWidth:220}).setLatLng(h.latlng).setContent(pinPopup(h)).openOn(lmap);}
  /* Built when the map is first drawn, so a page still works if the map library has not loaded. */
  let PinCanvasCls=null;const PinCanvas=function(h){if(!PinCanvasCls)PinCanvasCls=L.Layer.extend({
    initialize(homes){this._homes=homes||[];this._hits=[];this._raf=0;this._hot=pinHot;},
    setHomes(homes){this._homes=homes||[];this.schedule();},
    setHot(id){this._hot=id;this.schedule();},
    onAdd(map){this._map=map;this._canvas=L.DomUtil.create('canvas','hf-pin-canvas');map.getPanes().overlayPane.appendChild(this._canvas);
      map.on('moveend zoomend resize viewreset',this.schedule,this);map.on('click',this._onClick,this);this._draw();},
    onRemove(map){map.off('moveend zoomend resize viewreset',this.schedule,this);map.off('click',this._onClick,this);if(this._raf)cancelAnimationFrame(this._raf);this._raf=0;this._canvas?.remove();this._map=null;},
    schedule(){if(this._raf||!this._map)return;this._raf=requestAnimationFrame(()=>{this._raf=0;this._draw();});},
    _draw(){const map=this._map,canvas=this._canvas;if(!map||!canvas)return;const size=map.getSize();if(!size.x||!size.y)return;
      L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));
      const dpr=Math.min(window.devicePixelRatio||1,2),w=Math.round(size.x*dpr),h=Math.round(size.y*dpr);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';}
      const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,size.x,size.y);
      const zoom=map.getZoom(),bounds=map.getBounds().pad(.15),r=zoom>=15?5:zoom>=13?4:3,hits=[];
      let hotHit=null;
      for(let i=0;i<this._homes.length;i++){const home=this._homes[i],lat=Number(home.latlng[0]),lng=Number(home.latlng[1]);
        if(!bounds.contains([lat,lng]))continue;const pt=map.latLngToContainerPoint([lat,lng]);
        const hot=this._hot!=null&&String(home.id)===String(this._hot);const hit={x:pt.x,y:pt.y,r:r+5,home,hot};
        if(hot)hotHit=hit;else{this._paint(ctx,hit,r);hits.push(hit);}}
      if(hotHit){this._paint(ctx,hotHit,r+2);hits.push(hotHit);}
      this._hits=hits;},
    _paint(ctx,hit,r){ctx.beginPath();ctx.arc(hit.x,hit.y,r,0,Math.PI*2);ctx.fillStyle=hit.hot||loanOf(hit.home).assumable?'#c9a24d':'#1f4b7a';ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='#fff';ctx.stroke();},
    _onClick(e){if(!this._map)return;const pt=this._map.latLngToContainerPoint(e.latlng);let best=null;
      for(let i=0;i<this._hits.length;i++){const hit=this._hits[i],d=Math.hypot(hit.x-pt.x,hit.y-pt.y);if(d<=hit.r&&(!best||d<best.d))best={hit,d};}
      if(!best)return;const home=best.hit.home;setTimeout(()=>openPinHome(home),0);}
  });return new PinCanvasCls(h);};
  function drawPins(){if(!lmap)return;const full=mapShowsAll()&&state.pins&&state.pins.key===pinKey();const homes=mapHomesNow().filter(hasPoint);
    if(full){if(pinLayer){lmap.removeLayer(pinLayer);pinLayer=null;}markers={};
      if(!pinCanvas){pinCanvas=new PinCanvas(homes);lmap.addLayer(pinCanvas);}else pinCanvas.setHomes(homes);}
    else{if(pinCanvas){lmap.removeLayer(pinCanvas);pinCanvas=null;}
      if(pinLayer){lmap.removeLayer(pinLayer);pinLayer=null;}markers={};const group=L.layerGroup();
      homes.forEach(h=>{const m=markerFor(h,false);markers[h.id]=m;group.addLayer(m);});pinLayer=group;lmap.addLayer(group);}
    // A new search (city, price, beds…) re-centres the map on its homes, even after the visitor moved the map.
    const fk=pinKey();if(lmap._searchKey!==undefined&&lmap._searchKey!==fk&&!mapArea()){lmap._userMoved=false;}lmap._searchKey=fk;
    setMapCount();const fitToken=fk+'|'+(full?'pins':'page');if(!lmap._userMoved&&homes.length&&pinsFitted!==fitToken){pinsFitted=fitToken;fitMap();}}
  function initMap(){lmap?.remove();lmap=null;markers={};pinLayer=null;pinCanvas=null;pinsFitted=null;pinHot=null;const el=$('#hfMap');if(!el)return;
    if(!window.L){el.innerHTML='<div class="hf-map-off">The interactive map could not load. Check your connection and refresh.</div>';return;}
    lmap=L.map(el,{zoomControl:false,scrollWheelZoom:true,zoomAnimation:true,markerZoomAnimation:false}).setView([36.12,-115.1],10);
    lmap.on('dragstart zoomstart',()=>{if(!lmap._fitting)lmap._userMoved=true;});L.control.zoom({position:'topright'}).addTo(lmap);
    // Keep the visitor's map view when the page redraws for the new list.
    if(state.mapView&&mapArea()){lmap.setView(state.mapView.c,state.mapView.z,{animate:false});lmap._userMoved=true;}
    lmap.on('moveend',()=>{if(!lmap||!lmap._userMoved||lmap._fitting||!PAGED_ROUTES.includes(state.route))return;clearTimeout(state.mapAreaTimer);
      state.mapAreaTimer=setTimeout(()=>{if(!lmap)return;const b=lmap.getBounds(),r=n=>Math.round(n*1e5)/1e5,c=lmap.getCenter();
        const a={s:r(b.getSouth()),w:r(b.getWest()),n:r(b.getNorth()),e:r(b.getEast()),route:state.route,city:(state.filters||{}).city||''};
        const v=state.mapView;if(state.mapArea&&v&&v.z===lmap.getZoom()&&Math.abs(v.c[0]-c.lat)<1e-5&&Math.abs(v.c[1]-c.lng)<1e-5)return;   // the view was only put back after a redraw
        state.mapArea=a;state.mapView={c:[c.lat,c.lng],z:lmap.getZoom()};state.page=1;ensureMarket();},500);});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',maxZoom:19,updateWhenZooming:false,keepBuffer:2}).addTo(lmap);
    drawPins();setTimeout(()=>{if(!lmap)return;lmap.invalidateSize();if(!lmap._userMoved)fitMap();},450);}
  function mapView(){const ls=filterResults(state.filters);
    return `${heading('map')}<div class="studio-pillbar"><button data-go="advanced">Edit filters ↗</button><button data-action="save-search">♡ Save search</button><button data-go="alerts">Listing alerts ↗</button></div>${resultsToolbar(ls.length,'map')}<div class="studio-map-layout"><div class="studio-map"><div class="studio-map-world" id="mapWorld"><span class="map-neighborhood n1">NORTH LAS VEGAS</span><span class="map-neighborhood n2">LAS VEGAS</span><span class="map-neighborhood n3">HENDERSON</span><span class="map-neighborhood n4">BOULDER CITY</span><span class="map-water"></span><span class="map-mountain"></span>${ls.map(h=>`<button class="studio-map-marker" style="left:${h.coords?.[0]||40}%;top:${h.coords?.[1]||50}%" data-property="${h.id}" aria-label="View ${esc(h.name)}">${h.price>=1000000?'$'+(h.price/1000000).toFixed(1)+'M':'$'+Math.round(h.price/1000)+'K'}</button>`).join('')}</div><div class="map-controls"><button data-action="zoom-in" aria-label="Zoom in">+</button><button data-action="zoom-out" aria-label="Zoom out">−</button></div><div class="map-label">CONCEPTUAL MAP · NOT TO SCALE · MOCK TRESTLE PINS</div></div><div class="studio-map-rail">${cards(ls,true)}</div></div><p class="studio-disclaimer">This is a stylized illustration, not a navigable or geographically accurate map. Pin positions do not represent actual addresses.</p>`;
  }
  const sceneNames=()=>communities.map(c=>c.name);
  const communityPhotos={'Las Vegas':'assets/las-vegas.jpg?v=2','Henderson':'assets/henderson.jpg?v=2','North Las Vegas':'assets/north-las-vegas.jpg?v=2','Boulder City':'assets/boulder-city.jpg?v=2'};
  const assumableIn=city=>{const ls=MockAPI.listings.filter(h=>h.city===city&&h.assumable);return {n:ls.length,rate:ls.length?Math.min(...ls.map(h=>h.assumableRate)):null};};
  function themedCommunityCards(){return communities.map((c,i)=>{const a=assumableIn(c.name);return `<button class="studio-community-photo" data-community="${esc(c.name)}" aria-label="Explore ${esc(c.name)}"><img src="${communityPhotos[c.name]}" alt="Scenery from ${esc(c.name)}, Nevada" loading="lazy"/><span class="community-copy"><small>${esc(c.tag)}</small><strong>${esc(c.name)}</strong><i class="community-assum">${a.n?`${a.n} assumable · from ${pct(a.rate)}`:'Assumable homes coming soon'}</i><span>Explore community guide ↗</span></span></button>`;}).join('');}
  function communitiesView(){return `${heading('communities')}<div class="studio-region-toolbar"><div><span class="studio-eyebrow">LOCAL AREA GUIDES</span><h2>Four communities. <em>One valley.</em></h2><p>Compare the distinctive character, scenery and neighborhoods of the places Janardhan serves.</p></div></div><div class="studio-community-photos">${themedCommunityCards()}</div>
    <div class="cd-assum-strip"><div><span class="studio-eyebrow">LOW-RATE LOANS</span><strong>Assumable homes, by community</strong></div><div class="cd-assum-picks">${communities.map(c=>{const a=assumableIn(c.name);return `<button type="button" data-action="community-assumable" data-city="${esc(c.name)}"><b>${esc(c.name)}</b><span>${a.n} assumable home${a.n===1?'':'s'}</span>${a.rate!=null?`<em>from ${pct(a.rate)}</em>`:''}</button>`;}).join('')}</div></div>
    <div class="studio-notice">Explore the neighborhoods through photographs and local-area overviews. Listing facts come from the mock Trestle feed.</div>`;}
  const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;};
  const faqList=items=>`<div class="studio-faq">${items.map(([q,a],i)=>`<details ${i===0?'open':''}><summary>${esc(q)}<span aria-hidden="true">+</span></summary><p>${esc(a)}</p></details>`).join('')}</div>`;
  function alertSignup(city,id,title,sub,kind){return `<section class="cd-signup" id="${id}"><div><span class="studio-eyebrow">${kind==='report'?'MONTHLY MARKET REPORT':'LISTING ALERTS'}</span><h2>${title}</h2><p>${sub}</p></div><form class="${kind==='report'?'studioReportForm':'studioInlineAlert'} studio-form-body" data-city="${esc(city)}"><div class="studio-field-grid cols-2">${field('email','EMAIL *','<input type="email" required placeholder="you@example.com">')}${field('name','NAME','<input placeholder="Your name">')}${kind==='report'?field('frequency','DELIVERY','<select><option>Monthly</option><option>Quarterly</option></select>'):`${field('minPrice','MIN PRICE',`<select><option value="">No min</option>${PRICES.map(v=>`<option value="${v}">${usd(v)}</option>`).join('')}</select>`)}${field('maxPrice','MAX PRICE',`<select><option value="">No max</option>${PRICES.map(v=>`<option value="${v}">${usd(v)}</option>`).join('')}</select>`)}${field('minBeds','BEDS',`<select><option value="">Any</option>${[1,2,3,4,5].map(v=>`<option value="${v}">${v}+</option>`).join('')}</select>`)}`}</div><button class="studio-btn" type="submit">${kind==='report'?'Send me the report ↗':'Create my alert ↗'}</button><p class="studio-form-note">Saved to the database.</p></form></section>`;}
  const cityKey=()=>JSON.stringify({city:state.params.city||'Las Vegas',page:state.cdPage||1});
  async function ensureCity(){if(!DataPorts.liveFeed||state.route!=='community-detail')return;const key=cityKey();if(state.cityMarket&&state.cityMarket.key===key)return;const seq=state.citySeq=(state.citySeq||0)+1;const city=state.params.city||'Las Vegas',page=state.cdPage||1;
    let next={key,total:0,homes:[],error:true};
    try{const data=await fetch('/api/listings?'+new URLSearchParams({browse:'1',top:String(MARKET_PAGE),skip:String((page-1)*MARKET_PAGE),city})).then(r=>r.json());if(seq!==state.citySeq)return;if(data&&data.live)next={key,total:Number(data.total)||0,homes:DataPorts.homesFrom(data.properties,data.media,data.openHouses)};}catch{if(seq!==state.citySeq)return;}
    state.cityMarket=next;if(seq===state.citySeq&&state.route==='community-detail')paint();}
  function cityPager(total){const pages=Math.max(1,Math.ceil(total/MARKET_PAGE));if(pages<2)return '';const p=Math.min(state.cdPage||1,pages);
    return `<nav class="studio-pager" aria-label="Community pages">${pgFirst(p,'cd-page')}<button data-cd-page="${p-1}" ${p===1?'disabled':''} aria-label="Previous page">←</button>${pageJump(p,pages,'cd-page')}<button data-cd-page="${p+1}" ${p===pages?'disabled':''} aria-label="Next page">→</button>${pgLast(p,pages,'cd-page')}</nav>`;}
  function communityDetail(){const name=state.params.city||'Las Vegas',c=communities.find(c=>c.name===name)||communities[0],live=!!DataPorts.liveFeed,cityReady=live&&state.cityMarket&&state.cityMarket.key===cityKey(),areaHomes=live?(cityReady?state.cityMarket.homes:[]):MockAPI.listings.filter(h=>h.city===c.name),cityTotal=live?(cityReady?state.cityMarket.total:null):areaHomes.length;
    const asHomes=areaHomes.filter(h=>h.assumable),shown=state.cdAssumable?asHomes:areaHomes,minR=asHomes.length?Math.min(...asHomes.map(h=>h.assumableRate)):null;
    const active=areaHomes.filter(h=>h.status==='Active'),prices=areaHomes.map(h=>h.price);
    const snap=[[live?'Homes for sale':'Homes in sample set',cityTotal==null?'…':Number(cityTotal).toLocaleString()],[live?'Active on this page':'Active',active.length],['Median list price',usd(median(prices))],['Avg. price / sq ft',usd(areaHomes.length?areaHomes.reduce((s,h)=>s+h.price/h.sqft,0)/areaHomes.length:0)],['Avg. days on site',areaHomes.length?Math.round(areaHomes.reduce((s,h)=>s+h.daysOnSite,0)/areaHomes.length):0],['Price range',prices.length?`${usd(Math.min(...prices))} – ${usd(Math.max(...prices))}`:'—']];
    const tabs=[['cd-overview','Overview'],['cd-homes','Homes for sale'],['cd-report','Market report'],['cd-why','Why buyers love it'],['cd-faq','FAQs'],['cd-news','News'],['cd-alerts','Alerts']];
    return `<section class="studio-hero photo-hero cd-photo-hero"><img class="photo-hero-img" src="${communityPhotos[c.name]}" alt="${esc(c.name)} community scenery" decoding="async"><div class="photo-hero-copy"><nav class="photo-hero-crumbs" aria-label="Breadcrumb"><button data-action="close">Home</button><span>/</span><button data-go="communities">Communities</button><span>/</span><b>${esc(c.name)}</b></nav><span class="studio-eyebrow">${esc(c.tag)}</span><h1>Homes for sale in <em>${esc(c.name)}, NV</em></h1><p>${esc(c.subtitle||c.description)}</p><div class="photo-hero-actions"><button class="gold" data-jump="cd-homes">See homes for sale ↗</button><button class="ghost" data-jump="cd-alerts">Get listing alerts</button><button class="ghost" data-jump="cd-report">Monthly market report</button></div></div></section>
      <nav class="cd-tabs" aria-label="${esc(c.name)} guide sections">${tabs.map(([id,l])=>`<button data-jump="${id}">${l}</button>`).join('')}</nav>
      <section class="cd-overview" id="cd-overview"><div>${(c.intro||[c.description]).map(p=>`<p class="cd-lede">${esc(p)}</p>`).join('')}</div><aside><h2>Living in <em>${esc(c.name)}</em></h2>${(c.living||[]).map(p=>`<p>${esc(p)}</p>`).join('')}</aside></section>
      <div class="studio-section-title" id="cd-homes"><h2>${state.cdAssumable?'Assumable homes':'Homes for sale'} in <em>${esc(c.name)}.</em></h2><div class="studio-actions"><button class="studio-btn secondary" data-jump="cd-alerts">Get ${esc(c.name)} listing alerts</button><button class="studio-btn" data-action="filter-community" data-city="${esc(c.name)}">Open in search ↗</button></div></div>
      <div class="cd-home-switch"><div class="hf-switch" role="group" aria-label="Homes in ${esc(c.name)}"><button type="button" data-action="cd-homes" data-mode="all" class="${state.cdAssumable?'':'on'}">All homes <b>${cityTotal==null?'…':Number(cityTotal).toLocaleString()}</b></button><button type="button" data-action="cd-homes" data-mode="assumable" class="assum ${state.cdAssumable?'on':''}">Assumable <b>${asHomes.length}</b></button></div>${state.cdAssumable&&minR!=null?`<span class="cd-assum-note">Rates from <b>${pct(minR)}</b> vs ${pct(TODAY_RATE)} on a new loan today</span>`:''}</div>
      ${live&&!cityReady?loadingBox('Loading homes…'):shown.length?`<div class="studio-listing-grid">${cards(shown)}</div>${cityReady?cityPager(cityTotal):''}`:`<div class="studio-empty"><span>◇</span><h3>No assumable homes on this page.</h3><p>Switch back to all homes, or open the full search.</p></div>`}
      <section class="cd-snapshot" id="cd-report"><div><span class="studio-eyebrow">MARKET SNAPSHOT</span><h2>${esc(c.name)} at a <em>glance.</em></h2><p>${live?'The home count is the full city feed. Price and days figures are for the homes on this page.':'Prices, inventory and days on market. Figures below come from the sample listings on this site.'}</p><button class="studio-btn secondary" data-jump="cd-report-signup">Get the monthly report</button></div><dl>${snap.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>
      <section class="cd-why" id="cd-why"><div class="studio-section-title"><h2>Why buyers love <em>${esc(c.name)}.</em></h2></div><div class="cd-why-grid">${(c.why||[]).map(([t,d],i)=>`<article><span>0${i+1}</span><h3>${esc(t)}</h3><p>${esc(d)}</p></article>`).join('')}</div></section>
      <section class="cd-faq" id="cd-faq"><div><span class="studio-eyebrow">FREQUENTLY ASKED</span><h2>Questions about homes for sale in <em>${esc(c.name)}.</em></h2><p>Have a question we did not cover? Janardhan is happy to help.</p><button class="studio-btn" data-go="contact">Ask Janardhan ↗</button></div>${faqList(c.faqs||[])}</section>
      <section class="cd-sell"><div><span class="studio-eyebrow">FOR HOMEOWNERS</span><h2>Thinking of selling in <em>${esc(c.name)}?</em></h2><p>Find out what your home could sell for. Janardhan reviews recent ${esc(c.name)} sales and sends a clear price range.</p></div><button class="studio-btn" data-go="valuation">Get my home value ↗</button></section>
      <section id="cd-news"><div class="studio-section-title"><h2>${esc(c.name)} news <em>and insights.</em></h2><button data-go="blog">All articles ↗</button></div><button class="cd-news-card" data-article="3"><small>NOV 1, 2026 · VALLEY NEWS</small><strong>${esc(articles[3].title)}</strong><span>Community guides, assumable homes and tools for buyers and sellers across the Las Vegas Valley.</span><em>Read more ↗</em></button></section>
      <div class="studio-section-title"><h2>Nearby <em>communities.</em></h2></div><div class="cd-nearby">${communities.filter(x=>x.name!==c.name).map(x=>`<button data-community="${esc(x.name)}"><img src="${communityPhotos[x.name]}" alt="" loading="lazy"><strong>${esc(x.name)}</strong><span>${esc(x.subtitle||x.description)}</span></button>`).join('')}</div>
      <div id="cd-alerts">${alertSignup(c.name,'cd-alerts-form',`Be first to see new homes in <em>${esc(c.name)}.</em>`,'Tell us what you want, and new matches arrive in your inbox the day they list.','alert')}</div>
      ${alertSignup(c.name,'cd-report-signup',`The ${esc(c.name)} <em>market report.</em>`,`A monthly snapshot of prices, new listings and recent sales in ${esc(c.name)}.`,'report')}`;}
  function nextDays(n){const out=[],d=new Date();for(let i=1;i<=n;i++){const x=new Date(d.getFullYear(),d.getMonth(),d.getDate()+i);out.push({value:x.toISOString().slice(0,10),label:x.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})});}return out;}
  /* Admins only (Dec 24, 2026): the listing's agent remarks (MLS PrivateRemarks), read from the VOW feed when the page opens.
     Never shown to visitors or buyers: the server answers only admins. */
  const AREM={};
  function pdAgentRemarks(h){const u=MockAPI.currentUser&&MockAPI.currentUser();if(!u||u.role!=='admin'||DataPorts.mode!=='database')return '';
    const id=String(h.reference||h.mlsNumber||h.id||''),r=AREM[id];
    if(!r){AREM[id]={loading:true};Promise.resolve(MockAPI.agentRemarks?MockAPI.agentRemarks({key:h.listingKey||h.key||'',mls:id}):null).then(res=>{AREM[id]=res||{ok:false,error:'Could not load the agent remarks.'};if(state.route==='property-detail')paint();}).catch(()=>{AREM[id]={ok:false,error:'Could not load the agent remarks.'};});}
    const x=AREM[id];
    const body=x.loading?'<p class="adm-muted">Loading the agent remarks…</p>':x.ok&&x.found&&x.remarks?`<p class="pd-agent-text">${esc(x.remarks).replace(/\n/g,'<br>')}</p>`:x.ok&&x.found?'<p class="adm-muted">This listing has no agent remarks.</p>':x.ok?'<p class="adm-muted">This listing was not found in the MLS feed.</p>':`<p class="adm-muted">${esc(x.error||'Could not load the agent remarks.')}</p>`;
    // Showing instructions and mortgage records (Dec 27, 2026): from the same VOW record. Admins only.
    const kv=list=>`<dl class="pd-show-list">${list.map(([k,v])=>{const tel=/phone/i.test(k)&&/^[\d\s().+-]{7,}$/.test(v);return `<div><dt>${esc(k)}</dt><dd>${tel?`<a href="tel:${esc(v.replace(/[^\d+]/g,''))}">${esc(v)}</a>`:esc(v).replace(/\n/g,'<br>')}</dd></div>`;}).join('')}</dl>`;
    const load='<p class="adm-muted">Loading…</p>';
    const show=x.loading?load:x.ok&&x.found&&(x.showing||[]).length?kv(x.showing):x.ok&&x.found?'<p class="adm-muted">The MLS feed has no showing instructions for this listing.</p>':`<p class="adm-muted">${esc(x.error||'Could not load the showing instructions.')}</p>`;
    const mort=x.loading?load:x.ok&&x.found&&(x.mortgage||[]).length?kv(x.mortgage):x.ok&&x.found?`<p class="adm-muted">Your VOW feed has no mortgage or public-record fields for this listing${x.fieldCount?' (it sent '+x.fieldCount+' fields)':''}. Mortgage history in Matrix comes from Realist® tax data, a separate CoreLogic product.</p>`:'';
    const tag='<span class="pd-agent-tag">Admins only · not shown to buyers</span>';
    return `<section class="pd-agent-remarks pd-showing" aria-label="Showing instructions"><header><h3>Showing instructions</h3>${tag}</header>${show}</section>`
      +`<section class="pd-agent-remarks" aria-label="Agent remarks"><header><h3>Agent remarks</h3>${tag}</header>${body}</section>`
      +(mort?`<section class="pd-agent-remarks pd-mortgage" aria-label="Mortgage records"><header><h3>Mortgage records</h3>${tag}</header>${mort}</section>`:'')+pdListingHistory(h);}
  /* Admins only (Dec 25, 2026): the listing's history (status and price changes) from Trestle's HistoryTransactional,
     checked with each feed key. Says which feed has it: IDX history may be shown to buyers (per LVR rules); VOW-only may not. */
  const LHIST={};
  const lhVal=v=>{const s=String(v??'').trim();if(!s)return '<span class="adm-muted">—</span>';if(/^\d+(\.\d+)?$/.test(s)&&Number(s)>=1000)return usd(Number(s));return esc(s.length>80?s.slice(0,80)+'…':s);};
  function pdListingHistory(h){const id=String(h.reference||h.mlsNumber||h.id||''),r=LHIST[id];
    if(!r){LHIST[id]={loading:true};Promise.resolve(MockAPI.listingHistory?MockAPI.listingHistory({key:h.listingKey||h.key||'',mls:id}):null).then(res=>{LHIST[id]=res||{ok:false,error:'Could not load the listing history.'};if(state.route==='property-detail')paint();}).catch(()=>{LHIST[id]={ok:false,error:'Could not load the listing history.'};});}
    const x=LHIST[id];let body;
    if(x.loading)body='<p class="adm-muted">Checking the MLS feeds for listing history…</p>';
    else if(!x.ok)body=`<p class="adm-muted">${esc(x.error||'Could not load the listing history.')}</p>`;
    else{const feeds=x.feeds||[],withRows=feeds.find(f=>f.status==='ok'&&f.rows.length);
      const line=feeds.map(f=>`<span class="lh-feed ${f.status==='ok'?'ok':'no'}" title="${esc(f.error||'')}"><b>${esc(f.feed)} feed:</b> ${f.status==='ok'?(f.rows.length?`has history (${f.rows.length} change${f.rows.length===1?'':'s'})`:'has history, none for this listing'):f.status==='not-included'?'no history (not included)':'could not check'}</span>`).join('');
      const idxOk=feeds.some(f=>f.feed==='IDX'&&f.status==='ok');
      const note=feeds.some(f=>f.status==='ok')?`<p class="adm-muted lh-note">${idxOk?'History comes in the IDX feed, so it may be possible to show it to buyers. Check LVR’s display rules first.':'History is only in the VOW feed, so keep it to agents. Don’t show it to buyers.'}</p>`:'';
      const rows=withRows?withRows.rows.slice(0,100):[];
      body=`<p class="lh-feeds">${line}</p>${note}${rows.length?`<div class="adm-table-wrap"><table class="adm-table lh-table"><thead><tr><th>When</th><th>What changed</th><th>From</th><th>To</th></tr></thead><tbody>${rows.map(c=>`<tr><td data-sort="${esc(c.at)}">${c.at?esc(new Date(c.at).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})):'—'}</td><td>${esc(String(c.field||c.type||'').replace(/([a-z])([A-Z])/g,'$1 $2'))}</td><td>${lhVal(c.from)}</td><td>${lhVal(c.to)}</td></tr>`).join('')}</tbody></table></div><p class="adm-muted">From the ${esc(withRows.feed)} feed${withRows.rows.length>100?' · latest 100 changes':''}.</p>`:''}`;}
    return `<section class="pd-agent-remarks pd-history" aria-label="Listing history"><header><h3>Listing history</h3><span class="pd-agent-tag">Admins only · not shown to buyers</span></header>${body}</section>`;}
  /* A listing link opened directly (shared, bookmarked or refreshed): look the MLS number up in the feed. It used to show a sample home. */
  function pdLookup(){const id=String(state.params.id||'');
    if(DataPorts.liveFeed&&(!state.pdLook||state.pdLook.id!==id)){const look=state.pdLook={id,done:false};
      fetch('/api/listings?listingId='+encodeURIComponent(id)).then(r=>r.json()).then(d=>{if(d&&d.live)DataPorts.homesFrom(d.properties,d.media,d.openHouses);}).catch(()=>{}).then(()=>{look.done=true;if(state.route==='property-detail'&&String(state.params.id)===id)paint();});}
    if(state.pdLook&&state.pdLook.id===id&&state.pdLook.done){state.pdLook=null;return `<div class="studio-empty"><span>◇</span><h3>This listing could not be opened.</h3><p>It may no longer be in the MLS feed.</p><button class="studio-btn" data-go="search">Search all homes ↗</button></div>`;}
    return loadingBox('Loading this listing…');}
  function propertyDetail(){const found=findHome(state.params.id);if(!found&&(DataPorts.liveFeed||DataPorts.feedPending))return pdLookup();if(!found&&!DATA_READY)return loadingBox('Loading this listing…');
    // Known only from a map pin (no photos or remarks yet): load the full record first, so nothing half-empty flashes.
    if(found&&DataPorts.liveFeed&&!(found.photos&&found.photos.length)&&!found.image&&!found.description&&state.pdStubTried!==String(state.params.id)){const id=String(state.params.id);state.pdStubTried=id;
      fetch('/api/listings?listingId='+encodeURIComponent(found.reference||id)).then(r=>r.json()).then(d=>{if(d&&d.live)DataPorts.homesFrom(d.properties,d.media,d.openHouses);}).catch(()=>{}).then(()=>{if(state.route==='property-detail'&&String(state.params.id)===id)paint();});
      return loadingBox('Loading this listing…');}
    const h=found||MockAPI.listings[0];const saved=fav().includes(h.id),feats=(h.features||[]).filter(x=>x!=='Garage');
    const photos=(h.photos&&h.photos.length?h.photos:[h.image]).filter(Boolean);
    if(!photos.length)photos.push('data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="#eef0f3"/><text x="50%" y="50%" text-anchor="middle" font-family="Arial" font-size="40" fill="#6b7280">Photos coming soon</text></svg>'));
    const interiorSet=['Fireplace','Primary Bedroom Downstairs','Has Elevator','Accessibility','Basement'],exteriorSet=['Private Pool','Pool','No Pool','Has RV Parking','Horse Property','Gated Community','Golf Course'];
    /* QA issue CHR-03 (Dec 28, 2026): a fact is shown only when the MLS gave a real value: never "null", "undefined", "None" or 0. */
    const ok=v=>v!=null&&v!==''&&!(typeof v==='number'&&(!isFinite(v)||v===0))&&!/^(null|undefined|none|nan|0)$/i.test(String(v).trim()),
      L=(v,t)=>ok(v)?t:'';
    const views=(h.views||[]).filter(v=>ok(v));
    const groups=[
      ['Interior features',[L(h.beds,`${h.beds} bedrooms`),L(h.baths,`${h.baths} bathrooms`),L(h.sqft,`${Number(h.sqft).toLocaleString()} sq ft living area`),...feats.filter(x=>interiorSet.includes(x))].filter(Boolean)],
      ['Exterior features',[L(h.garage,`${h.garage}-car garage`),L(h.stories,`${h.stories} ${h.stories>1?'stories':'story'}`),L(h.lot,`${h.lot} acre lot`),...feats.filter(x=>exteriorSet.includes(x)),...views.map(v=>v+' view')].filter(Boolean)],
      ['Location information',[L(h.city,`City: ${h.city}`),L(h.subdivision,`Subdivision: ${h.subdivision}`),L(h.zip,`ZIP: ${h.zip}`),L(h.county,`County: ${h.county}`),L(h.state,`State: ${({NV:'Nevada',AZ:'Arizona',UT:'Utah',CA:'California'})[h.state]||h.state}`)].filter(Boolean)],
      ['School',[L(h.school,`District: ${h.school}`),'Confirm zoned elementary, middle and high schools for this address'].filter(Boolean)],
      ['Additional information',[L(h.reference,`Listing #: ${h.reference}`),L(h.status,`Status: ${h.status}`),L(h.office,`Listed by: ${h.office}`),L(h.type,`Property type: ${h.type}`),L(h.year,`Year built: ${h.year}`),`HOA: ${h.hoa?usd(h.hoa)+' / month':'None'}`,ok(h.sqft)&&ok(h.price)?`Price per sq ft: ${usd(h.price/h.sqft)}`:'',h.daysOnSite!=null&&h.daysOnSite!==''?`Days on site: ${h.daysOnSite}`:'',...feats.filter(x=>!interiorSet.includes(x)&&!exteriorSet.includes(x)),...(h.assumable?[...MockAPI.customFields().filter(f=>f.name!=='Loan program'&&f.category_id!=='cat-verification'&&(h.customValues||{})[f.id]).map(f=>`${f.name}: ${(h.customValues||{})[f.id]}`)]:[] )].filter(Boolean)]
    ];
    /* Multiple dwellings: building facts in place of the single-home ones, and only facts the MLS gave. */
    if(h.multi){const has=(v,t)=>v!=null&&v!==''&&Number(v)!==0?t:'';
      groups[0]=['The building',[`Type: ${h.type}`,has(h.units,`${h.units} units`),has(h.sqft,`${Number(h.sqft).toLocaleString()} sq ft in total`),has(h.beds,`${h.beds} bedrooms in total`),has(h.baths,`${h.baths} bathrooms in total`),has(h.year,`Built in ${h.year}`)].filter(Boolean)];
      groups[1]=['Income and price',[h.units?`Price per unit: ${usd(h.price/h.units)}`:'',h.sqft?`Price per sq ft: ${usd(h.price/h.sqft)}`:'',has(h.grossIncome,`Gross scheduled income: ${usd(h.grossIncome)}`),has(h.noi,`Net operating income (NOI): ${usd(h.noi)}`),h.noi||h.grossIncome?'':'The MLS record has no income figures. Ask Janardhan for rents and expenses.'].filter(Boolean)];
      groups[4]=['Additional information',[`Listing #: ${h.reference}`,`Status: ${h.status}`,has(h.lot,`${h.lot} acre lot`),has(h.garage,`${h.garage} garage spaces`),h.hoa?`HOA: ${usd(h.hoa)} / month`:'',h.daysOnSite!=null?`Days on site: ${h.daysOnSite}`:''].filter(Boolean)];
      groups.splice(3,1);}
    /* QA issue CHR-24 (Dec 28, 2026): similar = same kind of home in the same city, within about 30% of the price and 1 bedroom,
       from every home the page has loaded; scored, up to 3. Fewer is fine; the section says how they were chosen. */
    const simPool=(()=>{const seen=new Set(),out=[];for(const x of [...(state.market?.homes||[]),...(state.pins?.homes||[]),...MockAPI.listings])if(x&&!seen.has(x.id)){seen.add(x.id);out.push(x);}return out;})();
    const simScore=x=>{const dp=Math.abs(x.price-h.price)/Math.max(1,h.price),db=Math.abs((Number(x.beds)||0)-(Number(h.beds)||0));return (x.city===h.city?0:1)+dp*3+db*.5+(x.type===h.type?0:.5);};
    const similar=simPool.filter(x=>x.id!==h.id&&!!x.multi===!!h.multi&&x.status!=='Sold'&&ok(x.price)&&Math.abs(x.price-h.price)/Math.max(1,h.price)<=.3&&(h.multi||Math.abs((Number(x.beds)||0)-(Number(h.beds)||0))<=1)).sort((a,b)=>simScore(a)-simScore(b)).slice(0,3);
    return `<div class="studio-detail-breadcrumb"><button data-go="${h.multi?'multi-dwellings':'search'}">← Back to ${h.multi?'multi-family homes':'homes'}</button><span> / </span><span>${esc(h.city)} / ${esc(h.name)}</span></div>
     <div class="studio-property-intro"><div><span class="studio-eyebrow">${esc(h.tag)} · LISTING # ${esc(h.reference)}</span><h1>${esc(h.name)}</h1><p>${esc(h.city)} · ${esc(h.subdivision||'')} · ${esc(h.address)}</p>${badges(h)}${(h.verified||[]).length?`<div class="pd-verified">${h.verified.map(t=>`<span>${ICON.check}${esc(t)}</span>`).join('')}</div>`:''}</div><div class="property-heading-price">${usd(h.price)}<small>${h.multi?esc(multiFacts(h).join(' · ')):[L(h.beds,h.beds+' bd'),L(h.baths,h.baths+' ba'),L(h.sqft,Number(h.sqft).toLocaleString()+' sq ft')].filter(Boolean).join(' · ')}</small>${ok(h.office)?`<span class="pd-listed-by">Listed by ${esc(h.office)}</span>`:''}</div></div>
     <section class="pd-gallery" data-index="0"><div class="pd-gallery-main"><img id="pdMainPhoto" src="${esc(photos[0])}" alt="Photo 1 of ${photos.length}, ${esc(h.name)}"><button class="pd-nav prev" data-action="gallery" data-step="-1" aria-label="Previous photo">‹</button><button class="pd-nav next" data-action="gallery" data-step="1" aria-label="Next photo">›</button><span class="pd-count" id="pdCount">1 / ${photos.length}</span></div><div class="pd-thumbs">${photos.map((p,i)=>`<button data-action="gallery-go" data-index="${i}" class="${i===0?'active':''}" aria-label="Show photo ${i+1}"><img src="${esc(p)}" alt="" loading="lazy"></button>`).join('')}</div></section>${pdAgentRemarks(h)}
     <div class="pd-actionbar"><button class="studio-btn" data-action="pd-mode" data-mode="tour">Schedule tour</button><button class="studio-btn secondary" data-action="pd-mode" data-mode="info">Request info</button><button class="studio-btn secondary" data-action="share" data-id="${h.id}">Share</button>${MockAPI.currentUser&&MockAPI.currentUser()?.role==='admin'?`<button class="studio-btn secondary" data-action="sh-from-home" data-id="${h.id}" title="Admins: add this home to a buyer's Homes & showings list">+ Buyer's list</button>`:''}<button class="studio-btn secondary" data-fave="${h.id}">${saved?'♥ Saved':'♡ Save'}</button>${h.virtualTour?'<button class="studio-btn secondary" data-action="virtual-tour">▶ Virtual tour</button>':''}</div>
     <div class="pd-layout"><div class="pd-main">
      <section><h2>About this <em>property.</em></h2>${ok(h.description)?`<p>${esc(h.description)}</p>`:''}${h.multi||!(ok(h.beds)&&ok(h.baths)&&ok(h.type))?'':`<p>${esc(h.name)} is a ${h.beds}-bedroom, ${h.baths}-bathroom ${esc(String(h.type).toLowerCase())} in ${esc(h.subdivision||h.city)}${ok(h.year)?`, built in ${h.year}`:''}${ok(h.lot)?` on a ${h.lot}-acre lot`:''}${ok(h.garage)?` with a ${h.garage}-car garage`:''}.</p>`}</section>
      ${h.assumable?(()=>{const d=asDown(h),est=!(h.downPayment!=null&&h.downPayment!==''),tags=(h.verified||[]);const facts=[['Loan program',esc(h.loanType||'Not set')],['Assumable int. rate',`<b class="asl-rate">${pct(h.assumableRate)}</b>`],['Remaining balance',h.loanBalance?usd(h.loanBalance):'—'],['Down payment required',d==null?'—':usd(d)+(est?'<small>Estimated: list price minus remaining balance</small>':'')],['Rental restrictions',esc(h.rentalRestrictions||'Not known')],['Non-VA buyers accepted',esc(h.nonVaBuyers||'Not known')],['Monthly payment (PITI)',h.monthlyPayment?usd(h.monthlyPayment)+'<small>taxes &amp; insurance included</small>':'Not known'],['Balance loan term',asTerm(h.loanTermMonths)+(h.loanTermMonths?'<small>remaining</small>':'')]];return `<section class="pd-loan" id="pd-loan"><div class="pd-loan-head"><h2>Assumable <em>loan details.</em></h2>${verFlag(h,true)}</div><dl class="pd-loan-grid">${facts.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${tags.length?`<div class="pd-verified pd-loan-tags">${tags.map(t=>`<span>${ICON.check}${esc(t)}</span>`).join('')}</div>`:''}<p class="pd-loan-note">${isLoanVerified(h)?esc(verifiedDef()):'These loan details have not been verified yet.'} Assumption needs the loan servicer's approval of the buyer's credit and income.</p><div class="pd-loan-actions"><button class="studio-btn secondary" data-go="assumable-loans">All assumable properties ↗</button><button class="studio-btn secondary" data-go="assumable">How assumable loans work</button></div></section>${cmpSection(asCompare({price:h.price,balance:h.loanBalance,rate:h.assumableRate,months:h.loanTermMonths,taxAnnual:h.taxAnnual,piti:h.monthlyPayment}),'home-'+h.id,h.address||h.name,[h.city,h.reference?'MLS #'+h.reference:'',h.loanType?h.loanType+' loan':''].filter(Boolean).join(' - '))}`;})():''}
      <section><h2>Property <em>features.</em></h2><div class="pd-features">${groups.filter(g=>g[1].length).map(([t,items])=>`<div><h3>${t}</h3><ul>${items.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div></section>
      <section><h2>Map</h2>${pdHasLL(h)?`<div class="pd-map pd-map-live" id="pdMap" data-lat="${Number(h.latlng[0])}" data-lng="${Number(h.latlng[1])}" data-name="${esc(h.name||'')}" role="region" aria-label="Map of ${esc(h.address||h.name||'this home')}"></div>`:`<div class="pd-map"><span class="map-neighborhood n1">NORTH LAS VEGAS</span><span class="map-neighborhood n2">LAS VEGAS</span><span class="map-neighborhood n3">HENDERSON</span><span class="map-neighborhood n4">BOULDER CITY</span><i class="pd-pin" style="left:${h.coords?.[0]||50}%;top:${h.coords?.[1]||50}%"><b>${esc(h.name)}</b></i></div>`}<div class="studio-actions"><button class="studio-btn secondary" data-go="map">Open map search ↗</button><button class="studio-btn secondary" data-community="${esc(h.city)}">${esc(h.city)} community guide ↗</button>${pdHasLL(h)?`<a class="studio-btn secondary" href="https://www.google.com/maps/search/?api=1&query=${Number(h.latlng[0])},${Number(h.latlng[1])}" target="_blank" rel="noopener">Open in Google Maps ↗</a>`:''}</div>${pdHasLL(h)?'<p class="studio-form-note">Zoom with + and − or by double-clicking; click the map to zoom with the mouse wheel.</p>':'<p class="studio-form-note">Conceptual map. Pin position does not represent a real address.</p>'}</section>
      <section><h2>Mortgage <em>calculator.</em></h2><form id="studioPdCalc" class="pd-calc"><div class="studio-field-grid cols-2">${field('price','HOME PRICE',`<input type="number" min="0" step="1000" value="${h.price}">`)}${field('down','DOWN PAYMENT (%)','<input type="number" min="0" max="100" step="0.5" value="20">')}${field('rate','INTEREST RATE (%)','<input type="number" min="0" max="20" step="0.125" value="6.5">')}${field('years','LOAN TERM','<select><option value="30">30 years</option><option value="20">20 years</option><option value="15">15 years</option></select>')}</div><div class="pd-calc-out"><span>ESTIMATED MONTHLY PAYMENT</span><strong id="pdCalcTotal">—</strong><small id="pdCalcParts"></small></div></form></section>
      <section class="pd-two"><div><h2>Schools</h2><p>${h.school?`${esc(h.school)} serves ${esc(h.city)}. `:''}School zones change, so confirm the zoned schools for this exact address.</p><a class="studio-btn secondary" href="https://ccsd.net/" target="_blank" rel="noopener">Clark County School District ↗</a></div><div><h2>Getting around</h2><p>See walk, transit and bike scores for this address on Walk Score.</p><a class="studio-btn secondary" href="https://www.walkscore.com/score/${encodeURIComponent(/\b\d{5}\b\s*$/.test(String(h.address||''))?h.address:[h.address,h.city,h.state||'NV',h.zip].filter(ok).join(' '))}" target="_blank" rel="noopener">Walk Score for this address ↗</a></div></section>
     </div>
     <aside class="pd-aside"><form id="studioTourForm" class="studio-form-body pd-contact" data-mode="tour" data-id="${h.id}"><div class="pd-mode" role="tablist"><button type="button" role="tab" data-action="pd-mode" data-mode="tour" class="active">Schedule tour</button><button type="button" role="tab" data-action="pd-mode" data-mode="info">Request info</button></div>
      <div class="pd-tour-only"><span class="pd-label">Pick a day</span><div class="pd-days">${nextDays(3).map((d,i)=>`<label><input type="radio" name="date" value="${d.value}" ${i===0?'checked':''}><span>${d.label}</span></label>`).join('')}</div>${field('time','PREFERRED TIME','<select><option>Morning (9–12)</option><option>Afternoon (12–4)</option><option>Evening (4–7)</option></select>')}<div class="pd-type"><label><input type="radio" name="tourType" value="In person" checked> In person</label><label><input type="radio" name="tourType" value="Video chat"> Video chat</label></div></div>
      ${field('name','NAME *','<input required placeholder="Your name">')}${field('email','EMAIL *','<input type="email" required placeholder="you@example.com">')}${field('phone','PHONE','<input type="tel" placeholder="Your phone number">')}${field('message','MESSAGE',`<textarea rows="3">I'm interested in ${esc(h.name)} (${esc(h.reference)}).</textarea>`)}
      <button class="studio-btn" type="submit"><span class="pd-tour-only">Request this tour ↗</span><span class="pd-info-only">Send my request ↗</span></button><p class="studio-form-note">Janardhan gets your request by email and will reply soon.</p><div class="studio-form-status" role="status"></div></form>
      <div class="pd-agent"><img src="assets/janardhan-vangala.webp" alt=""><div><strong>Janardhan Vangala</strong><span>SOS Realty Group LLC</span><a href="tel:+17022151838">(702) 215-1838</a></div></div></aside></div>
     ${h.multi&&!similar.length?'':`<div class="studio-section-title"><h2>Similar <em>listings.</em></h2><button data-go="${h.multi?'multi-dwellings':'search'}" data-similar-city="${esc(h.city||'')}">More in ${esc(h.city||'this area')} ↗</button></div><p class="studio-form-note">${h.multi?'Other multi-family homes':`Homes in or near ${esc(h.city||'this area')}`} within about 30% of this price${h.multi?'':' and 1 bedroom'}.</p>${similar.length?`<div class="studio-listing-grid">${cards(similar)}</div>`:`<p class="studio-empty-mini">No close matches loaded yet. Search ${esc(h.city||'the area')} to see every home for sale there.</p>`}`}
     ${h.virtualTour?`<div class="pd-tour-modal" id="pdTour" role="dialog" aria-label="Virtual tour" hidden><div class="pd-tour-stage"><img src="${esc(photos[0])}" alt=""><img src="${esc(photos[1])}" alt=""><img src="${esc(photos[2])}" alt=""></div><div class="pd-tour-bar"><span>▶ VIRTUAL TOUR PREVIEW · ${esc(h.name)}</span><button class="studio-btn secondary" data-action="close-tour">Close ✕</button></div></div>`:''}`;}
  function calcPd(){const f=$('#studioPdCalc');if(!f)return;const d=Object.fromEntries(new FormData(f)),p=Number(d.price)||0,loan=p*(1-(Number(d.down)||0)/100),r=(Number(d.rate)||0)/1200,n=Number(d.years)*12,pi=r?loan*r/(1-Math.pow(1+r,-n)):loan/n,tax=p*.0065/12,ins=200,h=findHome(state.params.id),hoa=h?.hoa||0;
    $('#pdCalcTotal').textContent=usd(Math.round(pi+tax+ins+hoa))+' / mo';$('#pdCalcParts').textContent=`Principal & interest ${usd(Math.round(pi))} · Taxes ~${usd(Math.round(tax))} · Insurance ~${usd(ins)} · HOA ${usd(hoa)}. Estimate only.`;}
  function valuation(){return `${heading('valuation')}<div class="valuation-intro"><span>PERSONAL PROPERTY VALUATION REQUEST</span><p>Interested in finding out what your home may be worth? Share the details below and Janardhan can discuss valuation considerations with you. <strong>Your request is saved to the database.</strong></p></div>
    <form id="studioLeadForm" class="studio-form-body valuation-full"><h3>Tell us about your home</h3>
      <div class="studio-field-grid cols-2">
        ${field('email','EMAIL *','<input type="email" required placeholder="you@example.com">')}
        ${field('name','NAME *','<input required placeholder="Full name">')}
        ${field('phone','PHONE','<input type="tel" placeholder="Your phone number">')}
        ${field('address','PROPERTY ADDRESS *','<input required placeholder="Street address">')}
      </div>
      <div class="studio-field-grid cols-3">
        ${field('city','CITY *',`<select required><option value="">Select city</option>${communities.map(c=>`<option>${esc(c.name)}</option>`).join('')}</select>`)}
        ${field('state','STATE *','<input value="Nevada" required>')}
        ${field('zip','ZIP CODE *','<input inputmode="numeric" pattern="[0-9]{5}" required placeholder="89120">')}
      </div>
      ${field('propertyType','PROPERTY TYPE',`<select>${['House','Townhome','Condo','Lots/Land','Multi-Unit Residential','Mobile Home','Rental','Commercial','Farm','Residential'].map(x=>`<option>${x}</option>`).join('')}</select>`)}
      <fieldset class="valuation-options"><legend>Condition of property</legend>${['Excellent','Good','Fair','Needs Work','Poor'].map(x=>`<label><input type="radio" name="condition" value="${x}"> ${x}</label>`).join('')}</fieldset>
      <fieldset class="valuation-options"><legend>Bedrooms</legend>${[1,2,3,4,'5+'].map((x,i)=>`<label><input type="radio" name="bedrooms" value="${x}" ${i===0?'checked':''}> ${x}</label>`).join('')}</fieldset>
      <fieldset class="valuation-options"><legend>Bathrooms</legend>${[1,2,3,4,'5+'].map((x,i)=>`<label><input type="radio" name="bathrooms" value="${x}" ${i===0?'checked':''}> ${x}</label>`).join('')}</fieldset>
      ${field('additionalFeatures','ADDITIONAL ROOMS, SPECIAL FEATURES & UPGRADES','<textarea rows="4" placeholder="New roof, custom kitchen, nearby park, additional rooms..."></textarea>')}
      <div class="studio-field-grid cols-3">
        ${field('sqft','APPROXIMATE SIZE (SQ FT)','<input type="number" min="0" placeholder="e.g. 2300">')}
        ${field('kitchenAge','AGE OF KITCHEN (YEARS)','<input type="number" min="0" placeholder="e.g. 5">')}
        ${field('bathsAge','AGE OF BATHS (YEARS)','<input type="number" min="0" placeholder="e.g. 5">')}
      </div>
      ${field('message','COMMENTS *','<textarea rows="4" required placeholder="Tell Janardhan more about your property and your questions..."></textarea>')}
      <label class="valuation-consent"><input type="checkbox" name="contactConsent" required> I agree to be contacted about my request.</label>
      <button class="studio-btn" type="submit">Send valuation request ↗</button><p class="studio-form-note">Janardhan gets your request by email and will follow up.</p><div id="studioFormStatus" role="status"></div>
    </form>`;}
  function leadForm(){return `${heading('contact')}<div class="studio-form-feature"><div class="studio-form-story"><span class="mini">REAL ESTATE, PERSONALLY</span><h2>Tell us what <em>home means</em> to you.</h2><p>Whether you're planning a move, dreaming about a neighborhood, or simply have a question, we'd love to hear your story.</p><p>Janardhan reads every message himself and usually replies within one business day.</p></div><form id="studioLeadForm" class="studio-form-body"><h3>Start the conversation</h3><div class="studio-field-grid cols-2">${field('name','NAME','<input required placeholder="Your name">')}${field('email','EMAIL','<input type="email" required placeholder="you@example.com">')}${field('phone','PHONE (OPTIONAL)','<input type="tel" placeholder="(555) 000-0000">')}${field('intent','I AM INTERESTED IN','<select><option value="buy">Buying a home</option><option value="sell">Selling a home</option><option value="tour">Touring a property</option><option value="other">Just exploring</option></select>')}${field('message','YOUR MESSAGE','<textarea rows="5" placeholder="Tell us about your plans..." required></textarea>')}</div><label class="valuation-consent"><input type="checkbox" name="contactConsent" required> By sending this message, I agree that Janardhan Vangala and SOS Realty Group LLC may contact me by phone, text or email about my inquiry. Consent is not a condition of any purchase.</label><button class="studio-btn" type="submit">Send message ↗</button><p class="studio-form-note">Janardhan gets your message by email. You will get a short confirmation by email too.</p><div id="studioFormStatus" role="status"></div></form></div>`;}
  const guidePages={
    'buyer-guide':[['01','Get clear on your vision','Think about lifestyle, neighborhoods, commute, and how you use each room.'],['02','Set a comfortable budget','Explore financing and pre-approval before touring homes.'],['03','Explore every possibility','Search properties and view different communities.'],['04','Tour, evaluate, decide','Look at the layout, condition, and fit—then make your best offer.']],
    'seller-guide':[['01','Understand the market','Review comparable home sales and current buyer behavior.'],['02','Prepare your home','Focus on cleaning, light, repairs, and welcoming spaces.'],['03','Tell a memorable story','Use beautiful visuals and clear information to present your property.'],['04','Navigate the offers','Evaluate price, contingencies, timing, and the path to closing.']],
    staging:[['01','Make the first impression','Prioritize the front entry, natural light, and an inviting flow.'],['02','Edit the space','Remove excess furniture and allow every room to feel generous.'],['03','Add layered texture','Use greenery, textiles and warm light to bring character.'],['04','Photograph beautifully','Plan a polished, consistent visual story throughout the listing.']],
    'home-improvements':[['01','Start with condition','Fix obvious maintenance issues and address any safety concerns.'],['02','Paint with intention','A fresh, cohesive palette may help visitors visualize the space.'],['03','Focus on key rooms','Assess kitchen, bath and outdoor improvements against local expectations.'],['04','Measure before investing','Compare cost, likely appeal, timeline and your goals—not just trends.']]
  };
  function guideView(route){let a=guidePages[route]||guidePages['buyer-guide'];return `${heading(route)}<div class="studio-guide"><aside><span class="studio-eyebrow">A BETTER PATH FORWARD</span><strong>Every great move starts with a little clarity.</strong><p>This guide is general educational content, not financial, legal, or professional advice.</p><button data-go="contact" class="studio-btn secondary">Ask a question ↗</button></aside><main><div class="studio-section-title"><h2>The journey, <em>beautifully explained.</em></h2></div><div class="studio-timeline">${a.map(([num,title,desc])=>`<article class="studio-step"><span class="step-index">${num}</span><h3>${esc(title)}</h3><p>${esc(desc)}</p></article>`).join('')}</div><section class="studio-guide-cta"><span>READY FOR WHAT'S NEXT?</span><h2>Let's make your next move <em>count.</em></h2><button class="studio-btn" data-go="contact">Let's connect ↗</button></section></main></div>`;}
  /* ======================= Help: the User and Admin guides (Dec 22, 2026) =======================
     The guides are docs/user-guide.md (anyone) and docs/admin-guide.md (signed-in admins only; the server checks).
     They are Markdown with Mermaid diagrams, drawn here with the site's own copies of marked and mermaid
     (assets/vendor), loaded only when a guide is opened. Update the .md file with each feature change. */
  const GUIDES={user:{file:'docs/user-guide.md',title:'User guide'},admin:{file:'docs/admin-guide.md',title:'Admin guide'}};
  const loadScript=(src,test)=>test()?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=()=>ok();s.onerror=()=>no(new Error('Could not load '+src));document.head.appendChild(s);});
  let guideSeq=0;
  function guideBox(kind){const id='guide'+(++guideSeq);setTimeout(()=>guideRender(id,kind),0);
    return `<div class="guide" id="${id}" data-kind="${kind}"><div class="guide-loading">Loading the ${esc(GUIDES[kind].title.toLowerCase())}…</div></div>`;}
  async function guideRender(id,kind){const box=document.getElementById(id);if(!box)return;
    try{
      const res=await fetch('/'+GUIDES[kind].file+'?v='+Date.now(),{credentials:'same-origin',cache:'no-store'});
      if(res.status===403){box.innerHTML='<p class="crm-empty">The admin guide is for admins. Sign in with an admin account.</p>';return;}
      if(!res.ok)throw new Error('The guide could not be loaded ('+res.status+').');
      const md=await res.text();
      await loadScript('assets/vendor/marked.umd.js?v=1',()=>!!window.marked);
      const html=window.marked.parse(md,{gfm:true});
      const tmp=document.createElement('div');tmp.innerHTML=html;
      // Headings get ids for the contents list and links.
      const used=new Set();tmp.querySelectorAll('h2,h3').forEach(h=>{let s=slug(h.textContent).replace(/^\d+-/,'')||'section';while(used.has(s))s+='-2';used.add(s);h.id=kind+'-'+s;});
      const toc=[...tmp.querySelectorAll('h2')].map(h=>`<li><a href="#${h.id}" data-guide-jump="${h.id}">${esc(h.textContent)}</a></li>`).join('');
      const diagrams=[...tmp.querySelectorAll('pre > code.language-mermaid')];
      diagrams.forEach(c=>{const d=document.createElement('div');d.className='mermaid guide-diagram';d.textContent=c.textContent;c.parentElement.replaceWith(d);});
      tmp.querySelectorAll('table').forEach(t=>{const w=document.createElement('div');w.className='guide-table';t.replaceWith(w);w.appendChild(t);});
      tmp.querySelectorAll('a[href^="http"]').forEach(a=>{a.target='_blank';a.rel='noopener';});
      box.innerHTML=`${kind==='user'&&MockAPI.currentUser&&MockAPI.currentUser()?.role==='admin'?`<div class="guide-switch"><button type="button" class="adm-mini ghost" data-action="guide-admin">Open the Admin guide ↗</button></div>`:''}
        <div class="guide-layout"><nav class="guide-toc" aria-label="Contents"><b>Contents</b><ul>${toc}</ul><button type="button" class="adm-link" data-action="guide-print">Print or save as PDF</button></nav><article class="guide-body">${tmp.innerHTML}</article></div>`;
      if(diagrams.length){
        await loadScript('assets/vendor/mermaid.min.js?v=11.16.1',()=>!!window.mermaid);
        window.mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:'base',fontFamily:'inherit',
          themeVariables:{primaryColor:'#fbf6ea',primaryBorderColor:'#b8975a',primaryTextColor:'#1f2937',lineColor:'#8a7a5a',secondaryColor:'#eef3fc',tertiaryColor:'#f3eefc',fontSize:'15px'},flowchart:{curve:'basis',htmlLabels:true}});
        await window.mermaid.run({nodes:[...box.querySelectorAll('.guide-diagram')]});
      }
    }catch(e){box.innerHTML=`<p class="crm-empty">${esc(e.message||'The guide could not be loaded.')} Reload the page to try again.</p>`;}}
  function helpView(){return `${heading('help')}<section class="studio-help">${guideBox('user')}</section>`;}
  document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('[data-guide-jump],[data-action="guide-print"],[data-action="guide-admin"]');if(!a)return;
    if(a.dataset.guideJump){e.preventDefault();document.getElementById(a.dataset.guideJump)?.scrollIntoView({behavior:'smooth',block:'start'});return;}
    if(a.dataset.action==='guide-print'){e.preventDefault();document.body.classList.add('guide-printing');window.print();setTimeout(()=>document.body.classList.remove('guide-printing'),500);return;}
    if(a.dataset.action==='guide-admin'){e.preventDefault();e.stopPropagation();window.RealEstateStudio?.open('admin');setTimeout(()=>{const b=document.createElement('button');b.dataset.action='adm-tab';b.dataset.tab='help';document.querySelector('.adm-side')?.appendChild(b);b.click();b.remove();},400);}},true);
  /* Buyer: "Homes Janardhan picked for you" (Saved homes). Only for a signed-in buyer whose email matches a contact
     with shared homes; admins see the lists on the contact screen instead. */
  const BUYER_STAGE={'Suggested':'Suggested for you','Showing scheduled':'Showing scheduled','Toured':'You toured it','Second showing':'Second showing','Watch list':'On your watch list','Offer':'Offer in progress','Under contract':'Under contract 🎉','Closed':'Closed — congratulations!','Rejected':'Passed','Offer lost':'Offer not accepted','Off market':'No longer available'};
  function buyerHomesBox(){const u=MockAPI.currentUser&&MockAPI.currentUser();if(!u||u.role==='admin'||!MockAPI.getShowings)return '';const all=MockAPI.getShowings();if(!all.length)return '';
    const on=all.filter(h=>!['Rejected','Offer lost','Off market'].includes(h.stage)&&h.buyerReaction!=='Pass'),off=all.filter(h=>!on.includes(h));
    const fmt=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(String(v||''));if(!m)return '';const d=new Date(+m[1],m[2]-1,+m[3]).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});if(!m[4])return d;const h=+m[4];return `${d} at ${h%12||12}:${m[5]} ${h>=12?'PM':'AM'}`;};
    const ddR=MockAPI.dd('showing.reject','');const reasons=(ddR&&ddR.length?ddR:['Price','Location','Layout','Condition','Size','HOA','Schools','Lot / yard','Noise / traffic','Other']).filter(r=>r!=='Sold to someone else');
    const card=h=>{const r=h.buyerReaction,open=state.bhOpen===h.id;return `<article class="bh-card ${r?'r-'+r.toLowerCase():''}"><div class="bh-photo">${h.photo?`<img src="${esc(h.photo)}" alt="" loading="lazy">`:'<span>🏠</span>'}</div>
      <div class="bh-body"><span class="bh-stage">${esc(BUYER_STAGE[h.stage]||h.stage)}</span><h3>${h.mls||h.listingKey?`<button type="button" class="bh-addr" data-action="pc-open" data-key="${esc(h.listingKey||'')}" data-mls="${esc(h.mls||'')}">${esc(h.address)}</button>`:esc(h.address)}</h3>
        <p class="bh-facts">${h.price?'$'+Number(h.price).toLocaleString('en-US'):''}${[h.beds?h.beds+' bd':'',h.baths?h.baths+' ba':'',h.sqft?Number(h.sqft).toLocaleString('en-US')+' sqft':''].filter(Boolean).map(x=>' · '+x).join('')}${h.city?' · '+esc(h.city):''}</p>
        ${h.showingAt&&h.stage==='Showing scheduled'?`<p class="bh-when">📅 ${esc(fmt(h.showingAt))}</p>`:''}
        <div class="bh-acts" role="group" aria-label="Your answer">${[['Love','♥ Love it'],['Watch','👁 Watch'],['Tour','📅 Request a showing'],['Pass','✕ Not for me']].map(([k,l])=>`<button type="button" class="${r===k?'on':''}" data-action="bh-react" data-id="${esc(h.id)}" data-r="${k}" aria-pressed="${r===k}">${l}</button>`).join('')}</div>
        ${open||r==='Pass'||h.buyerComment?`<form class="bh-note" data-id="${esc(h.id)}">${r==='Pass'?`<label>Why not?<select name="reason"><option value="">Pick a reason</option>${reasons.map(x=>`<option ${x===h.buyerReason?'selected':''}>${esc(x)}</option>`).join('')}</select></label>`:''}
          <label>Note to Janardhan<textarea name="comment" rows="2" maxlength="1000" placeholder="What you liked, what you didn't, questions…">${esc(h.buyerComment||'')}</textarea></label><button class="studio-btn secondary" type="submit">Send</button></form>`:`<button type="button" class="bh-add-note" data-action="bh-note" data-id="${esc(h.id)}">Add a note for Janardhan</button>`}
      </div></article>`;};
    return `<section class="bh-box"><div class="studio-section-title"><h2>Homes Janardhan <em>picked for you.</em></h2><span class="bh-sub">Tell him what you think of each one. He sees your answers right away.</span></div>
      <div class="bh-grid">${on.map(card).join('')||'<p class="studio-empty-note">Nothing open right now.</p>'}</div>
      ${off.length?`<details class="bh-off" ${off.some(h=>h.id===state.bhOpen)?'open':''}><summary>Passed or no longer available (${off.length})</summary><div class="bh-grid">${off.map(card).join('')}</div></details>`:''}</section>`;}
  function calcView(){return `${heading('calculator')}<div class="studio-calculator"><form class="studio-calc-form" id="studioCalcForm"><div class="studio-section-title"><h2>Make the numbers <em>make sense.</em></h2></div>${[["price","HOME PRICE",850000,250000,4000000,25000],["down","DOWN PAYMENT (%)",20,0,50,1],["rate","INTEREST RATE (%)",6.5,1,12,.1],["years","LOAN TERM (YEARS)",30,10,30,5],["tax","PROPERTY TAX RATE (%)",.65,0,3,.05],["insurance","HOME INSURANCE / YEAR",2400,0,12000,100]].map(([n,l,v,min,max,step])=>`<div class="studio-range"><div class="studio-range-top"><label for="c-${n}">${l}</label><strong id="o-${n}">${['price','insurance'].includes(n)?usd(v):v+(n==='years'?' years':'%')}</strong></div><input id="c-${n}" name="${n}" type="range" min="${min}" max="${max}" step="${step}" value="${v}" aria-label="${l}"></div>`).join('')}</form><div class="studio-calculator-results"><span class="calc-label">ESTIMATED MONTHLY PAYMENT</span><div class="calc-total" id="calcTotal">$0 <small>/ MO</small></div><div class="studio-pie"><span>YOUR PLAN</span></div><div class="studio-breakdown"><span><i></i> PRINCIPAL + INTEREST <b id="calcPI">—</b></span><span><i></i> TAXES <b id="calcTax">—</b></span><span><i></i> INSURANCE <b id="calcInsurance">—</b></span></div><p class="studio-calc-disclaimer">Illustrative calculations only. Excludes mortgage insurance, HOA fees, closing costs, utilities and other expenses. Rates and taxes vary. Not a lending offer or quote.</p><button class="studio-btn secondary" data-go="search">Explore homes ↗</button></div></div>`;}
  function alertsView(){const all=MockAPI.getAlerts();return `${heading('alerts')}<div class="studio-form-feature"><div class="studio-form-story"><span class="mini">NEVER MISS A POSSIBILITY</span><h2>Stay close to <em>what moves you.</em></h2><p>Choose a city, a budget, and how often to hear from Janardhan. The alert is saved to the database.</p><div class="studio-note-3d"></div></div><form id="studioAlertForm" class="studio-form-body"><h3>Create a listing alert</h3><div class="studio-field-grid cols-2">${field('email','EMAIL *','<input type="email" required placeholder="you@example.com">')}${field('name','NAME','<input placeholder="Your name">')}${field('city','CITY',`<select>${optionCity()}</select>`)}${field('type','PROPERTY TYPE',`<select><option value="">Any type</option>${TYPES.map(v=>`<option>${v}</option>`).join('')}</select>`)}${field('minPrice','MIN PRICE',`<select><option value="">No min</option>${PRICES.map(v=>`<option value="${v}">${usd(v)}</option>`).join('')}</select>`)}${field('maxPrice','MAX PRICE',`<select><option value="">No max</option>${PRICES.map(v=>`<option value="${v}">${usd(v)}</option>`).join('')}</select>`)}${field('minBeds','BEDS',`<select><option value="">Any</option>${[1,2,3,4,5].map(v=>`<option value="${v}">${v}+</option>`).join('')}</select>`)}${field('minBaths','BATHS',`<select><option value="">Any</option>${[1,2,3,4,5].map(v=>`<option value="${v}">${v}+</option>`).join('')}</select>`)}${field('frequency','FREQUENCY','<select><option>Instant</option><option>Daily</option><option>Weekly</option></select>')}</div><label class="valuation-consent"><input type="checkbox" name="openHouses"> Also tell me about open houses that match</label><button class="studio-btn" type="submit">Save alert ↗</button><p class="studio-form-note">Saved to the database.</p><div id="studioFormStatus" role="status"></div></form></div>${all.length?`<div class="studio-section-title"><h2>Your saved <em>alerts.</em></h2></div><div class="studio-storage-grid">${all.map(a=>`<div class="studio-card padded"><small>${esc(a.frequency)} · ${esc(a.city||'All communities')}</small><h3>${esc(a.email)}</h3><p>${a.type||'Any type'} · ${a.minPrice?usd(a.minPrice):'No min'} – ${a.maxPrice?usd(a.maxPrice):'no max'}${a.minBeds?` · ${a.minBeds}+ beds`:''}${a.minBaths?` · ${a.minBaths}+ baths`:''}</p><button class="studio-btn secondary" data-action="toggle-alert" data-id="${a.id}">${a.active?'Pause alert':'Resume alert'}</button> <button class="studio-btn secondary danger" data-action="remove-alert" data-id="${a.id}">Delete</button> <span class="studio-alert-active">${a.active?'ACTIVE':'PAUSED'}</span></div>`).join('')}</div>`:''}`;}
  /* Every saved home, not only the ones this visit has loaded: the rest (a multiple dwelling, a home never browsed) are
     looked up by MLS number, and the page redraws when they arrive. Dec 26, 2026. */
  const SAVED_ASKED=new Set();
  function savedHomes(){const ids=fav(),homes=[],missing=[];
    ids.forEach(id=>{const h=findHome(id);if(h)homes.push(h);else if(!SAVED_ASKED.has(id))missing.push(id);});
    if(missing.length&&DataPorts.fetchListingIds){missing.forEach(id=>SAVED_ASKED.add(id));DataPorts.fetchListingIds(missing).then(n=>{if(n)paint();}).catch(()=>{});}
    return homes;}
  function organizerView(){let favorites=savedHomes(),saved=MockAPI.getSavedSearches(),alerts=MockAPI.getAlerts();const nFav=fav().length,waiting=nFav>favorites.length;return `${heading('organizer')}${MockAPI.currentUser()?'':`<div class="studio-note-bar" role="note"><span>You're not signed in, so these saves are kept on this browser only. <b>Sign in or create a free account</b> to keep them on all your devices and get email alerts; what you saved here moves to your account.</span><button class="studio-btn" data-go="account">Sign in</button></div>`}<div class="studio-stat-bar"><div><strong>${nFav}</strong><span>FAVORITE HOMES</span></div><div><strong>${saved.length}</strong><span>SAVED SEARCHES</span></div><div><strong>${alerts.length}</strong><span>LISTING ALERTS</span></div></div>${buyerHomesBox()}<div class="studio-section-title"><h2>Homes you've <em>saved.</em></h2><button data-go="search">Find more homes ↗</button></div><div class="studio-listing-grid">${favorites.length?cards(favorites)+(waiting?`<p class="studio-form-note">Loading ${nFav-favorites.length} more saved home${nFav-favorites.length===1?'':'s'}…</p>`:''):waiting?`<p class="studio-form-note">Loading your ${nFav} saved home${nFav===1?'':'s'}…</p>`:'<div class="studio-empty"><span>♡</span><h3>Your collection begins here.</h3><p>Tap the heart on a home to save it.</p><button class="studio-btn" data-go="search">Discover homes ↗</button></div>'}</div><div class="studio-storage-grid"><section class="studio-card padded"><h3>Saved searches</h3>${saved.length?saved.map(s=>`<div class="studio-storage-item"><div><strong>${esc(s.city||'All communities')} · ${s.minBeds?`${s.minBeds}+ beds`:'Any beds'}</strong><p>${s.maxPrice?'Up to '+usd(s.maxPrice):'Any price'}</p></div><button class="studio-btn secondary" data-action="apply-saved" data-id="${s.id}">Open ↗</button><button class="studio-delete" data-action="delete-search" data-id="${s.id}" aria-label="Delete saved search">×</button></div>`).join(''):'<p class="studio-empty-mini">No saved searches yet. Save a search from the property page to revisit it later.</p>'}<button class="studio-btn secondary" data-go="advanced">Explore searches ↗</button></section><section class="studio-card padded"><h3>Your email alerts</h3>${alerts.length?alerts.map(a=>`<div class="studio-storage-item"><div><strong>${esc(a.city||'All communities')}</strong><p>${esc(a.frequency)} · ${a.active?'Active':'Paused'}</p></div><span class="studio-alert-btns"><button class="studio-btn secondary" data-action="toggle-alert" data-id="${a.id}">${a.active?'Pause':'Resume'}</button><button class="studio-btn secondary danger" data-action="remove-alert" data-id="${a.id}" aria-label="Delete alert">Delete</button></span></div>`).join(''):'<p class="studio-empty-mini">No alerts yet. Create one and we email you new homes that match.</p>'}<button class="studio-btn secondary" data-go="alerts">Manage alerts ↗</button></section></div>`;}
  function blogView(){return `${heading('blog')}<div class="studio-journal-grid">${articleOrder.map(i=>[articles[i],i]).map(([a,i])=>`<button class="studio-journal-card" data-article="${i}"><span class="studio-journal-art">${articleArt[i]}</span><span class="studio-journal-text"><small>${a.category} · ${a.read}</small><strong>${esc(a.title)}</strong><span>READ THE STORY ↗</span></span></button>`).join('')}</div>`;}
  function articleView(){let a=articles[Number(state.params.article)||0]||articles[0];return `<div class="studio-detail-breadcrumb"><button data-go="blog">← All stories</button><span> / &nbsp; ${esc(a.category)}</span></div><article class="studio-article"><span class="studio-eyebrow">${a.category} · ${a.read}</span><h1>${esc(a.title)}</h1><div class="studio-article-cover">${articleArt[articles.indexOf(a)]}</div>${a.body.map((p,i)=>`<p>${esc(p)}</p>${i===0?'<h2>What matters most?</h2>':''}`).join('')}<div class="studio-guide-cta"><h2>Make your next move <em>extraordinary.</em></h2><button class="studio-btn" data-go="search">Search homes ↗</button></div></article>`;}
  function aboutAgent(){return `${heading('about-agent')}<section class="studio-agent-profile"><div class="studio-agent-portrait"><img src="assets/janardhan-vangala.webp" alt="Portrait of Janardhan Vangala" loading="lazy"></div><div><span class="studio-eyebrow">SOS REALTY GROUP LLC · YOUR NEVADA AGENT</span><h2>Local guidance.<br><em>Personal attention.</em></h2><p>Janardhan Vangala works with buyers, sellers and investors in Las Vegas, Henderson, North Las Vegas and Boulder City. He brings a steady, informed approach to real estate decisions: understand your needs, lay out the available options and help with each step through closing.</p><p>Whether your question is about a neighborhood, pricing a property or qualifying for an FHA or VA assumable loan, Janardhan can help you explore the next step.</p><img src="assets/sos-realty-logo.png" class="studio-agent-logo" alt="SOS Realty Group logo"><div class="studio-actions"><a class="studio-btn" href="tel:+17022151838">Call (702) 215-1838 ↗</a><button class="studio-btn secondary" data-go="contact">Send a message ↗</button><a class="studio-btn secondary" href="mailto:realtorjanardhan@gmail.com">Email Janardhan ↗</a></div><div class="studio-agent-address">SOS Realty Group LLC · 3450 E. Russell Rd, Suite 209 · Las Vegas, NV 89120 · Brokerage License B.143998</div></div></section><div class="studio-section-title"><h2>How Janardhan <em>works.</em></h2></div><div class="cd-why-grid three">${[['Clear advice','Pricing, timing and financing options explained plainly, so you can decide with confidence.'],['Valley-wide reach','Las Vegas, Henderson, North Las Vegas and Boulder City, plus the areas in between.'],['Creative financing','Help finding and qualifying for homes with assumable FHA and VA loans.']].map(([t,d],i)=>`<article><span>0${i+1}</span><h3>${t}</h3><p>${d}</p></article>`).join('')}</div><div class="studio-section-title"><h2>Explore the <em>communities.</em></h2></div><div class="studio-community-grid">${themedCommunityCards()}</div>`;}
  const assumableFaqs=[['What is an assumable mortgage?','It is an existing home loan that a buyer can take over from the seller. The buyer keeps the seller’s interest rate, remaining balance and remaining term, so when the existing rate is lower than today’s rates, the monthly payment can be lower, too.'],['Which loans are usually assumable?','FHA, VA and USDA loans are generally assumable with the servicer’s approval. Most conventional loans include a due-on-sale clause, so they usually cannot be assumed.'],['Do I have to qualify to assume a loan?','Yes. The loan servicer reviews your credit, income and debts, much like a new loan, so it helps to gather your documents before you make an offer.'],['How do I pay the difference between the price and the loan balance?','You cover that gap at closing, either in cash or with a second loan. Because the gap can be large, Janardhan will help you run the numbers before you tour.'],['Do I need to be a veteran to assume a VA loan?','No. A non-veteran can often assume a VA loan with servicer approval. However, the seller’s VA entitlement may stay tied to the loan unless a qualified veteran buyer substitutes their own, so sellers should understand that trade-off.'],['How long does an assumption take?','Assumptions usually take longer than a standard closing, because the servicer must review and approve the buyer. Plan for extra time and keep in close touch with the servicer.'],['Where can I find assumable homes for sale in Las Vegas?','Start with the listings on this page. Janardhan tracks listings that note an assumable loan across the whole Las Vegas REALTORS® MLS.']];
  /* ---------- Assumable properties: every listing with an assumable loan, in one table ---------- */
  const isLoanVerified=h=>!!(h.assumableVerified||(h.verified||[]).includes('Loan verified'));
  const verFlag=(h,big)=>isLoanVerified(h)?`<span class="asl-ver yes${big?' big':''}" title="${esc(verifiedDef())}">${ICON.check}Verified</span>`:`<span class="asl-ver no${big?' big':''}" title="Loan details have not been verified yet. Confirm them with the loan servicer.">Not verified</span>`;
  const AS_COLS=[['name','Property'],['verified','Verified'],['price','List price'],['loanType','Loan program'],['assumableRate','Assumable int. rate'],['loanBalance','Remaining balance'],['downPayment','Down payment required'],['rentalRestrictions','Rental restrictions'],['nonVaBuyers','Non-VA buyers accepted'],['loanTermMonths','Balance loan term'],['compare','vs new loan']];
  const asTerm=m=>{if(m==null||m==='')return '—';m=Math.round(Number(m));if(!(m>=0))return '—';const y=Math.floor(m/12),mo=m%12;return [y?`${y} year${y===1?'':'s'}`:'',mo||!y?`${mo} month${mo===1?'':'s'}`:''].filter(Boolean).join(' ');};
  /* Loan term typed as years + months; stored as months. */
  const termBoxes=(name,months,req)=>{const m=months===''||months==null?null:Math.round(Number(months));return `<span class="term-ym"><label><input type="number" name="${name}Y" min="0" max="40" step="1" inputmode="numeric" value="${m==null?'':Math.floor(m/12)}" aria-label="Years" ${req?'required':''}> years</label><label><input type="number" name="${name}M" min="0" max="11" step="1" inputmode="numeric" value="${m==null?'':m%12}" aria-label="Months"> months</label></span>`;};
  const termValue=(form,name)=>{const y=String(form.elements[name+'Y']?.value||'').trim(),m=String(form.elements[name+'M']?.value||'').trim();if(!y&&!m)return '';return String((Number(y)||0)*12+(Number(m)||0));};
  /* Down payment required = list price − remaining balance. */
  const downCalc=(price,balance)=>{const p=Number(price),b=Number(balance);return balance!==''&&balance!=null&&p>0&&b>=0?Math.max(0,Math.round(p-b)):'';};
  const asDown=h=>h.downPayment!=null&&h.downPayment!==''?Number(h.downPayment):(h.loanBalance?Math.max(0,h.price-h.loanBalance):null);
  /* Photo for a row on the Assumable / Turnkey rentals pages: the listing photo, or a plain tile until it loads. */
  const aslImg=h=>h.image?`<img src="${esc(h.image)}" alt="" loading="lazy">`:`<span class="asl-noimg" aria-hidden="true">${ICON.home||'⌂'}</span>`;
  const isAdm=()=>MockAPI.currentUser&&MockAPI.currentUser()?.role==='admin';
  /* Live site: fetch photos for records the browser does not have yet, once, then repaint. */
  function fillPhotos(homes){if(!DataPorts.liveFeed||!DataPorts.fetchListings)return;state.photoAsked=state.photoAsked||new Set();
    const keys=homes.filter(h=>h.fromRecord&&h.listingKey&&!state.photoAsked.has(h.listingKey)).map(h=>h.listingKey).slice(0,200);if(!keys.length)return;
    keys.forEach(k=>state.photoAsked.add(k));DataPorts.fetchListings(keys).then(n=>{if(n&&['assumable-loans','rentals'].includes(state.route))paint();}).catch(()=>{});}
  /* ---------- Assumable properties: map view ----------
     Signed investors and the admin see each home at its spot. Everyone else sees only the grid square
     (about 1.7 × 1.4 miles) a deal is in, worked out on the server; the exact spot never reaches the browser. */
  const aslViewToggle=()=>`<div class="asl-view" role="group" aria-label="Show as">${[['table','Table'],['map','Map']].map(([v,l])=>`<button type="button" data-action="as-view" data-view="${v}" class="${(state.asView||'table')===v?'on':''}" aria-pressed="${(state.asView||'table')===v}">${l}</button>`).join('')}</div>`;
  let aslMapData=null,aslMapObj=null;
  function aslMapBlock(mode,list){aslMapData={mode,list};const placed=mode==='full'?list.filter(hasPoint).length:list.filter(t=>t.area).length;
    return `<div class="asl-map-wrap"><div id="aslMap" class="asl-map" role="region" aria-label="Map of assumable properties"></div>
      <p class="asl-map-note">${mode==='full'?`${placed} of ${list.length} shown on the map${placed<list.length?' (the rest have no map location yet)':''}. Click a pin for the home.`
        :`Each shaded square is the area a deal is in, about 1.7 × 1.4 miles, not the home itself. ${placed} of ${list.length} deals are on the map. Click a square to see its deals. Sign the Investor Access Agreement to see exact locations and addresses.`}</p></div>`;}
  function aslMapInit(el){el.dataset.on='1';if(!window.L){el.innerHTML='<div class="hf-map-off">The map could not load. Check your connection and refresh.</div>';return;}
    try{aslMapObj?.remove();}catch{}const {mode,list}=aslMapData||{mode:'teaser',list:[]};
    const m=L.map(el,{center:[36.13,-115.15],zoom:10,minZoom:9,maxZoom:mode==='full'?19:13,scrollWheelZoom:false});aslMapObj=m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',maxZoom:19}).addTo(m);
    const bounds=[];
    if(mode==='full'){const grp=L.markerClusterGroup?L.markerClusterGroup({maxClusterRadius:40,showCoverageOnHover:false}):L.layerGroup();
      list.filter(hasPoint).forEach(h=>{const mk=L.marker(h.latlng,{icon:L.divIcon({className:'asl-pin',html:`<span>${esc(pct(h.assumableRate))}</span>`,iconSize:null,iconAnchor:[24,30]}),title:h.address||h.name});
        mk.bindPopup(`<div class="asl-pop"><b>${esc(h.address||h.name)}</b><span>${esc(h.city||'')}${h.reference?` · MLS #${esc(h.reference)}`:''}</span><span>${usd(h.price)} · ${esc(h.loanType||'')} ${esc(pct(h.assumableRate))}</span><span>Balance ${h.loanBalance?usd(h.loanBalance):'—'} · down ${asDown(h)!=null?usd(asDown(h)):'—'}</span><button type="button" data-property="${h.id}">Open the home →</button></div>`);
        grp.addLayer(mk);bounds.push(h.latlng);});m.addLayer(grp);}
    else{const cells=new Map();list.forEach(t=>{if(!t.area)return;const k=t.area.lat+','+t.area.lng;if(!cells.has(k))cells.set(k,{a:t.area,deals:[]});cells.get(k).deals.push(t);});
      for(const {a,deals} of cells.values()){const h=a.size/2,b=[[a.lat-h,a.lng-h],[a.lat+h,a.lng+h]];bounds.push(...b);
        const best=Math.min(...deals.map(d=>d.rate??99));
        const r=L.rectangle(b,{color:'#b8913a',weight:1.5,fillColor:'#c9a24e',fillOpacity:.28}).addTo(m);
        r.bindTooltip(`${deals.length} deal${deals.length===1?'':'s'} · from ${pct(best)}`,{permanent:true,direction:'center',className:'asl-area-lbl'});
        r.bindPopup(`<div class="asl-pop"><b>${deals.length} deal${deals.length===1?'':'s'} in this area</b><span>${esc([...new Set(deals.map(d=>d.city).filter(Boolean))].join(', ')||'Las Vegas area')}</span>${deals.map(d=>`<button type="button" class="asl-pop-deal" data-action="as-deal" data-id="${esc(d.deal)}"><b>Deal ${esc(d.deal)}</b> ${esc(d.program)} · ${d.rate!=null?pct(d.rate):'—'} · ${d.payment?usd(d.payment)+'/mo':'—'}<small>Down ${d.downPayment!=null?usd(d.downPayment):'—'} · balance ${d.balance?usd(d.balance):'—'} →</small></button>`).join('')}</div>`,{maxWidth:320});}}
    if(bounds.length)m.fitBounds(bounds,{padding:[30,30],maxZoom:mode==='full'?14:12});
    m.on('click focus',()=>m.scrollWheelZoom.enable());m.on('mouseout blur',()=>m.scrollWheelZoom.disable());setTimeout(()=>m.invalidateSize(),60);}
  /* True once the site's data (assumable loans, rentals, saved homes) has finished loading; until then, empty lists say Loading. */
  var DATA_READY=false;
  /* Loan-to-value: remaining balance ÷ list price, in %. For an assumption a higher LTV is better: less cash for the equity gap. */
  const asLtv=h=>Number(h.price)>0&&Number(h.loanBalance)>0?Number(h.loanBalance)/Number(h.price)*100:null;
  /* Admin "Best deals" on Assumable properties (Dec 27, 2026): lowest rate, highest LTV, and the best of both (ranked on both). */
  function asBest(all){const ok=all.filter(h=>Number(h.assumableRate)>0),byRate=[...ok].sort((a,b)=>a.assumableRate-b.assumableRate),withL=ok.filter(h=>asLtv(h)!=null),byLtv=[...withL].sort((a,b)=>asLtv(b)-asLtv(a));
    const rR=new Map(byRate.map((h,i)=>[h.id,i])),rL=new Map(byLtv.map((h,i)=>[h.id,i])),both=[...withL].sort((a,b)=>(rR.get(a.id)+rL.get(a.id))-(rR.get(b.id)+rL.get(b.id))||a.assumableRate-b.assumableRate);
    // Seven more lists (Dec 27, 2026), using the same numbers as the "vs new loan" column.
    const cmp=new Map(ok.map(h=>[h.id,asCompare({price:h.price,balance:h.loanBalance,rate:h.assumableRate,months:h.loanTermMonths,taxAnnual:h.taxAnnual,piti:h.monthlyPayment})]));
    const withC=ok.filter(h=>cmp.get(h.id)),C=h=>cmp.get(h.id),newRate=cmpCfg().rate;
    const bySave=withC.filter(h=>C(h).monthly>0).sort((a,b)=>C(b).monthly-C(a).monthly);
    const byCash=ok.filter(h=>asDown(h)!=null).sort((a,b)=>asDown(a)-asDown(b)||a.assumableRate-b.assumableRate);
    const by5=withC.filter(h=>C(h).int5Ben>0).sort((a,b)=>C(b).int5Ben-C(a).int5Ben);
    const rentOk=h=>!/(yes|restrict|not allowed|no rentals?|prohibit|min(imum)?)/i.test(String(h.rentalRestrictions||''))||/^(no|none)\b/i.test(String(h.rentalRestrictions||''));
    const rentOf=h=>Number(h.grossIncome)>0?Number(h.grossIncome)/12:null,payOf=h=>C(h)?C(h).a.payment+(Number(h.hoa)||0):null;
    const inv=withC.filter(h=>rentOk(h)&&(rentOf(h)||Number(h.sqft)>0)).map(h=>({h,flow:rentOf(h)!=null?rentOf(h)-payOf(h):null,perSq:Number(h.sqft)>0?payOf(h)/Number(h.sqft):null}));
    const byInv=inv.sort((a,b)=>(b.flow!=null)-(a.flow!=null)||(a.flow!=null?b.flow-a.flow:a.perSq-b.perSq));
    const byNonVa=ok.filter(h=>/^yes/i.test(String(h.nonVaBuyers||''))).sort((a,b)=>a.assumableRate-b.assumableRate);
    const byTerm=ok.filter(h=>Number(h.loanTermMonths)>0&&h.assumableRate<newRate).sort((a,b)=>b.loanTermMonths-a.loanTermMonths||a.assumableRate-b.assumableRate);
    const byNew=ok.filter(h=>h.daysOnSite!=null?h.daysOnSite<=7:h.newListing).sort((a,b)=>(a.daysOnSite??99)-(b.daysOnSite??99));
    const yrs=m=>{const y=Math.floor(m/12),mo=m%12;return (y?y+' yr':'')+(y&&mo?' ':'')+(mo?mo+' mo':'');};
    const extra={save:h=>usd(C(h).monthly)+'/mo less',cash:h=>usd(asDown(h))+' to assume',five:h=>usd(C(h).int5Ben)+' less interest in 5 yrs',
      inv:h=>{const x=inv.find(i=>i.h===h);return x.flow!=null?(x.flow>=0?usd(x.flow)+'/mo cash flow':usd(-x.flow)+'/mo short of rent'):'$'+x.perSq.toFixed(2)+'/sq ft payment';},
      nonva:h=>'Non-VA buyers: '+esc(h.nonVaBuyers),term:h=>yrs(Number(h.loanTermMonths))+' left at '+pct(h.assumableRate),fresh:h=>h.daysOnSite!=null?(h.daysOnSite===0?'Listed today':h.daysOnSite+' day'+(h.daysOnSite===1?'':'s')+' on market'):'New listing'};
    const item=(h,x)=>{const d=asDown(h),l=asLtv(h);return `<button type="button" class="asl-best-item" data-property="${h.id}"><b>${esc(h.address||h.name)}</b>${x?`<em>${x(h)}</em>`:''}<span>${pct(h.assumableRate)} · LTV ${l!=null?(+l.toFixed(1))+'%':'—'} · ${d!=null?usd(d)+' down':'down —'}</span><small>${esc(h.city||'')} · ${usd(h.price)}${h.loanType?' · '+esc(h.loanType):''}</small></button>`;};
    const card=(t,sub,list,x)=>`<div class="asl-best-card"><h4>${t}</h4><p>${sub}</p>${list.slice(0,3).map(h=>item(h,x)).join('')||'<p class="adm-muted">None yet.</p>'}</div>`;
    return ok.length?`<section class="asl-best" aria-label="Best assumable deals"><header><h3>Best deals</h3><span>Admins only</span></header><div class="asl-best-grid">
      ${card('Lowest rate','Lowest assumable interest rate.',byRate)}${card('Highest LTV','Balance closest to the price: the least cash to assume.',byLtv)}${card('Best of both','Ranked on rate and LTV together.',both)}
      ${card('Biggest monthly savings','Payment vs a new '+pct(newRate)+' loan on the same price.',bySave,extra.save)}
      ${card('Least cash to close','Smallest gap between price and balance, in dollars.',byCash,extra.cash)}
      ${card('Most interest saved','Interest saved over the first 5 years vs a new loan.',by5,extra.five)}
      ${card('Best for investors','No rental restriction on file. Cash flow where the MLS has the income, otherwise the lowest payment per sq ft.',byInv.map(i=>i.h),extra.inv)}
      ${card('Open to non-VA buyers','VA loans any buyer can assume, lowest rate first.',byNonVa,extra.nonva)}
      ${card('Longest at the low rate','Most years left on a rate below today\u2019s.',byTerm,extra.term)}
      ${card('New this week','On the market 7 days or less.',byNew,extra.fresh)}</div></section>`:'';}
  function assumableLoansView(){if(invLocked()||(isAdm()&&state.asPreview))return assumableTeaserView();
    const all=DataPorts.mode==='database'&&DataPorts.recordHomes?DataPorts.recordHomes([]).assumable:MockAPI.listings.filter(h=>h.assumable),key=state.asSort||'assumableRate',dir=state.asDir||1,prog=state.asProgram||'';
    const programs=[...new Set(all.map(h=>h.loanType||'Not set'))].sort();
    const hc=h=>asCompare({price:h.price,balance:h.loanBalance,rate:h.assumableRate,months:h.loanTermMonths,taxAnnual:h.taxAnnual,piti:h.monthlyPayment});
    // Admins only (Dec 27, 2026): loan-to-value, the remaining balance as a share of the price. Higher = less cash to assume.
    const adm=isAdm(),cols=adm?AS_COLS.flatMap(c=>c[0]==='loanBalance'?[c,['ltv','LTV %']]:[c]):AS_COLS;
    const val=(h,k)=>k==='ltv'?asLtv(h):k==='compare'?(()=>{const r=hc(h);return r?-r.monthly:null;})():k==='nonVaBuyers'?(h.nonVaBuyers||'Not known'):k==='verified'?(isLoanVerified(h)?0:1):k==='downPayment'?asDown(h):k==='loanType'?(h.loanType||'Not set'):h[k];
    const vOnly=!!state.asVerified,nVer=all.filter(isLoanVerified).length;
    const ls=all.filter(h=>(!prog||(h.loanType||'Not set')===prog)&&(!vOnly||isLoanVerified(h))).sort((a,b)=>{const x=val(a,key),y=val(b,key);if(x==null&&y==null)return 0;if(x==null)return 1;if(y==null)return -1;return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y)))*dir;});
    const rates=all.map(h=>Number(h.assumableRate)).filter(n=>!Number.isNaN(n)&&n>0);
    const avg=rates.length?rates.reduce((a,b)=>a+b,0)/rates.length:null;
    const head=cols.map(([k,l])=>`<th scope="col" aria-sort="${key===k?(dir>0?'ascending':'descending'):'none'}"><button type="button" data-action="as-sort" data-key="${k}" class="${key===k?'on':''}">${k==='compare'?esc(cmpHead()):l}<span aria-hidden="true">${key===k?(dir>0?' ▲':' ▼'):''}</span></button></th>`).join('');
    const row=h=>{const d=asDown(h),est=!(h.downPayment!=null&&h.downPayment!=='');return `<tr>
      <td><button type="button" class="asl-home" data-property="${h.id}">${aslImg(h)}<span><b>${esc(h.address||h.name)}</b><small>${h.city?esc(h.city):''}${h.name&&h.name!==h.address?` · ${esc(h.name)}`:''}</small><small class="asl-status">${esc(h.status||'')}${h.reference?` · MLS #${esc(h.reference)}`:''}</small></span></button></td>
      <td data-label="Verified">${verFlag(h)}</td>
      <td data-label="List price">${usd(h.price)}</td>
      <td data-label="Loan program"><span class="asl-prog">${esc(h.loanType||'Not set')}</span></td>
      <td data-label="Assumable int. rate"><b class="asl-rate">${pct(h.assumableRate)}</b></td>
      <td data-label="Remaining balance">${h.loanBalance?usd(h.loanBalance):'—'}</td>
      ${adm?`<td data-label="LTV %" class="asl-ltv">${asLtv(h)!=null?(+asLtv(h).toFixed(1))+'%':'—'}</td>`:''}
      <td data-label="Down payment required">${d==null?'—':usd(d)}${d!=null&&est?'<small>est. price − balance</small>':''}</td>
      <td data-label="Rental restrictions">${esc(h.rentalRestrictions||'Not known')}</td>
      <td data-label="Non-VA buyers accepted">${esc(h.nonVaBuyers||'Not known')}</td>
      <td data-label="Balance loan term">${asTerm(h.loanTermMonths)}</td>
      <td data-label="${esc(cmpHead())}"><button type="button" class="asl-cmp" data-property="${h.id}" data-cmp="1" title="Open the home and its full comparison">${cmpCell(hc(h))}</button></td></tr>`;};
    const empty=!DATA_READY&&!all.length?'Loading…':DataPorts.mode!=='database'?'The database is not connected, so assumable loan details cannot be loaded. Start the site with the local server and reload.':all.length?'No assumable properties match these filters.':'No assumable properties yet. Add loan details in Admin → Listings &amp; loans.';
    fillPhotos(all);
    const waitingAs=isAdm()?(DataPorts.remoteState?.assumable_review||MockAPI.assumableReview?.()||[]).filter(r=>!r.review_status||r.review_status==='New').length:0;
    return `${heading('assumable-loans')}${isAdm()?`<div class="asl-admin">Admin view · full addresses and MLS numbers. Visitors see this page only after signing the Investor Access Agreement. <button type="button" class="adm-link" data-action="as-preview">Preview as a visitor</button>${waitingAs?` <b>${waitingAs.toLocaleString()}</b> found listings are waiting for your review.`:''} <button type="button" class="adm-link" data-go="admin">Open Admin ↗</button></div>${asBest(all)}`:''}
    <div class="asl-kpis"><div><span>ASSUMABLE PROPERTIES</span><b>${all.length}</b></div><div><span>LOWEST RATE</span><b>${rates.length?pct(Math.min(...rates)):'—'}</b></div><div><span>AVERAGE RATE</span><b>${avg!=null?pct(avg):'—'}</b></div><div><span>VERIFIED LOANS</span><b>${nVer}<small> of ${all.length}</small></b></div></div>
    <div class="asl-bar"><div class="asl-filter" role="group" aria-label="Loan program">${[['','All programs'],...programs.map(p=>[p,p])].map(([v,l])=>`<button type="button" data-action="as-program" data-program="${esc(v)}" class="${prog===v?'on':''}" aria-pressed="${prog===v}">${esc(l)}</button>`).join('')}<button type="button" data-action="as-verified" class="asl-vbtn ${vOnly?'on':''}" aria-pressed="${vOnly}">${ICON.check}Verified only</button></div><span>${ls.length} of ${all.length} shown</span></div>
    ${aslViewToggle()}${state.asView==='map'?aslMapBlock('full',ls):''}<div class="asl-wrap" ${state.asView==='map'?'hidden':''}><table class="asl-table"><caption class="sr-only">Assumable properties and loan details</caption><thead><tr>${head}</tr></thead><tbody>${ls.map(row).join('')||`<tr><td colspan="${cols.length}" class="asl-empty">${empty}</td></tr>`}</tbody></table></div>
    <p class="studio-disclaimer">Loan details are entered by Janardhan and must be confirmed with the loan servicer. Assumption needs the servicer's approval of the buyer's credit and income. Where no down payment is entered, the figure shown is the list price minus the remaining balance (the equity gap). <button class="adm-link" data-go="assumable">How assumable loans work ↗</button></p>`;
  }
  /* ======================= New Home Search (NewHomeSource Professional, by Zonda) ======================= */
  // Janardhan's branded new-home search from his MLS. Change this one line if the address ever changes.
  const NHS_URL='https://www.showingnew.com/janardhanvangala';
  function newHomeSearchView(){
    return `${heading('new-home-search')}
    <div class="nhs-bar"><span>Powered by NewHomeSource Professional</span><span><button class="adm-link" data-go="new-construction">Builder deals</button><a href="${NHS_URL}" target="_blank" rel="noopener">Open full screen ↗</a></span></div>
    <div class="nhs-frame-wrap"><iframe class="nhs-frame" src="${NHS_URL}" title="New home search: every builder community, plan and quick move-in home, from NewHomeSource Professional" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="geolocation; fullscreen"></iframe></div>
    <p class="studio-disclaimer">This search is provided by NewHomeSource Professional, powered by Zonda, through Janardhan’s MLS. It covers builder communities, floor plans and quick move-in homes, including homes not listed on the MLS. If the search does not load, or signing in to save homes does not work in your browser, <a href="${NHS_URL}" target="_blank" rel="noopener">open it in a new tab</a>.</p>`;}
  /* ======================= New Construction page ======================= */
  const NC={city:'',builder:'',status:'',maxPrice:'',beds:''};
  const ncHomes=()=>MockAPI.listings.filter(h=>h.newConstruction&&h.status!=='Sold');
  const ncFiltered=()=>ncHomes().filter(h=>(!NC.city||h.city===NC.city)&&(!NC.builder||h.builder===NC.builder)&&(!NC.status||h.buildStatus===NC.status)&&(!NC.maxPrice||h.price<=Number(NC.maxPrice))&&(!NC.beds||h.beds>=Number(NC.beds))).sort((a,b)=>a.price-b.price);
  const ncDealDate=v=>v?new Date(v+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'';
  const NC_STATUS=['Move-in ready','Under construction','To be built'];
  function ncResults(){const ls=ncFiltered(),all=ncHomes();
    return `<p class="nc-count" role="status">${ls.length} of ${all.length} new-construction home${all.length===1?'':'s'}${ls.length&&ls.length<all.length?' match your filters':''}</p>
      ${ls.length?`<div class="studio-listing-grid">${cards(ls)}</div>`:`<div class="nc-empty"><p>${all.length?'No new-construction homes match these filters.':'No new-construction homes are listed right now.'}</p>${all.length?'<button class="studio-btn secondary" data-action="nc-clear">Clear filters</button>':''}<button class="studio-btn" data-go="contact">Ask Janardhan about upcoming releases</button></div>`}`;}
  function newConstructionView(){const all=ncHomes(),deals=MockAPI.getDeals(),builders=[...new Set(all.map(h=>h.builder).filter(Boolean))].sort(),cities=[...new Set(all.map(h=>h.city))].sort();
    const from=all.length?Math.min(...all.map(h=>h.price)):null,ready=all.filter(h=>h.buildStatus==='Move-in ready').length;
    const sel=(name,label,opts)=>`<label><span>${label}</span><select name="${name}">${opts.map(([v,t])=>`<option value="${esc(v)}" ${String(NC[name])===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
    const dealCard=d=>`<article class="nc-deal"><header><span class="nc-deal-type">${esc(d.type)}</span>${d.amount?`<b>${esc(d.amount)}</b>`:''}</header><h3>${esc(d.title)}</h3>
      <p class="nc-deal-where">${esc(d.builder)}${d.community?' · '+esc(d.community):''}${d.city?' · '+esc(d.city):''}</p>${d.details?`<p>${esc(d.details)}</p>`:''}
      <footer>${d.endsOn?`<span>Ends ${esc(ncDealDate(d.endsOn))}</span>`:'<span>No end date set</span>'}<span class="nc-deal-links">${all.some(h=>h.builder===d.builder)?`<button class="adm-link" data-action="nc-builder" data-builder="${esc(d.builder)}">See their homes</button>`:''}${d.link?`<a href="${esc(d.link)}" target="_blank" rel="noopener noreferrer">Builder details ↗</a>`:''}</span></footer></article>`;
    return `${heading('new-construction')}
    <div class="studio-pillbar"><button class="studio-btn" data-go="new-home-search">Search every builder community ↗</button><button class="studio-btn secondary" data-jump="nc-homes">Browse MLS new homes ↓</button>${deals.length?'<button class="studio-btn secondary" data-jump="nc-deals">Current builder deals ↓</button>':''}<button class="studio-btn secondary" data-go="contact">Talk with Janardhan</button></div>
    <div class="asl-kpis nc-kpis"><div><span>NEW-CONSTRUCTION HOMES</span><b>${all.length}</b></div><div><span>BUILDERS</span><b>${builders.length}</b></div><div><span>MOVE-IN READY</span><b>${ready}</b></div><div><span>STARTING FROM</span><b>${from!=null?usd(from):'—'}</b></div></div>
    ${deals.length?`<section id="nc-deals" class="nc-deals-wrap"><div class="studio-section-title"><h2>Builder deals <em>right now.</em></h2></div><div class="nc-deals">${deals.map(dealCard).join('')}</div><p class="studio-disclaimer">Incentives change often and usually need the builder’s preferred lender or a contract by a set date. Janardhan confirms the current terms with the builder before you sign.</p></section>`:''}
    <section id="nc-homes"><div class="studio-section-title"><h2>New-construction homes <em>for sale.</em></h2></div>
      <form class="nc-filters" id="ncFilters" onsubmit="return false">
        ${sel('city','Area',[['','All areas'],...cities.map(c=>[c,c])])}
        ${sel('builder','Builder',[['','All builders'],...builders.map(b=>[b,b])])}
        ${sel('maxPrice','Max price',[['','Any price'],...[400000,500000,600000,750000,1000000].map(v=>[v,usd(v)])])}
        ${sel('beds','Beds',[['','Any beds'],...[2,3,4,5].map(v=>[v,v+'+ beds'])])}
        <div class="nc-status" role="group" aria-label="Build status">${[['','All'],...NC_STATUS.map(s=>[s,s])].map(([v,t])=>`<button type="button" data-action="nc-status" data-status="${esc(v)}" class="${NC.status===v?'on':''}" aria-pressed="${NC.status===v}">${esc(t)}</button>`).join('')}</div>
      </form>
      <div id="ncResults">${ncResults()}</div></section>
    <div class="cd-why-grid three nc-steps">${[['Bring your agent on the first visit','Many builders only work with your agent if the agent comes with you or registers you before your first visit to the sales office.'],['Compare more than the price','Lot premiums, upgrade costs, HOA fees and the builder’s lender incentives change the real cost. Janardhan compares them side by side.'],['Inspect before you close','A new home still needs independent inspections, before the drywall goes up and before the final walkthrough.']].map(([t,d],i)=>`<article><span>STEP 0${i+1}</span><h3>${t}</h3><p>${d}</p></article>`).join('')}</div>
    <p class="studio-disclaimer">New-construction homes come from the MLS feed (listings marked as new construction). Builder deals are entered by Janardhan and must be confirmed with the builder. Until the live feed is connected, the builders shown are fictional samples.</p>`;}
  function ncPaintResults(){const r=$('#ncResults');if(r)r.innerHTML=ncResults();}
  function ncInput(e){const f=e.target.closest('#ncFilters');if(!f||!e.target.name||!(e.target.name in NC))return false;NC[e.target.name]=e.target.value;ncPaintResults();return true;}
  function ncDo(action,t){
    if(action==='nc-status'){NC.status=t.dataset.status||'';root.querySelectorAll('#ncFilters .nc-status button').forEach(b=>{const on=(b.dataset.status||'')===NC.status;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);});ncPaintResults();return true;}
    if(action==='nc-clear'){Object.assign(NC,{city:'',builder:'',status:'',maxPrice:'',beds:''});paint();return true;}
    if(action==='nc-builder'){Object.assign(NC,{city:'',builder:t.dataset.builder||'',status:'',maxPrice:'',beds:''});paint();setTimeout(()=>$('#nc-homes')?.scrollIntoView({behavior:'smooth',block:'start'}),50);return true;}
    return false;}

  /* ======================= Admin → Closed Homes ======================= */
  const chMoney=n=>n==null?'—':usd(n);
  const chDate=v=>v?new Date(v+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'—';
  const chLeads=()=>(MockAPI.getLeads()||[]).slice().sort((a,b)=>String(a.lastName||a.name).localeCompare(String(b.lastName||b.name))||String(a.firstName).localeCompare(String(b.firstName)));
  function chFiltered(){const q=A.chQ.toLowerCase();return MockAPI.getClosed().filter(c=>(!q||[c.id,c.firstName,c.lastName,c.address,c.builder,c.lender,c.leadId].join(' ').toLowerCase().includes(q))&&fMatch(A.chYear,c.year)&&fMatch(A.chFin,c.financing));}
  function chRows(){const ls=chFiltered(),all=MockAPI.getClosed(),vol=ls.reduce((t,c)=>t+(c.salePrice||0),0);
    const name=(c,k)=>c.leadMissing?`<span class="adm-muted" title="The linked contact no longer exists">Contact removed</span>`:`<button type="button" class="tk-lead ch-name" data-action="crm-open-task-lead" data-id="${esc(c.leadId)}" title="Open contact ${esc(c.leadId)}">${esc(c[k]||'—')}</button>`;
    return `<div class="ch-kpis"><div><span>CLOSINGS</span><b>${ls.length}</b>${ls.length<all.length?`<small>of ${all.length}</small>`:''}</div><div><span>TOTAL VOLUME</span><b>${usd(vol)}</b></div><div><span>AVERAGE PRICE</span><b>${ls.length?usd(Math.round(vol/ls.length)):'—'}</b></div><div><span>WITH A LOAN OR ASSUMPTION</span><b>${ls.filter(c=>c.financing!=='Cash').length}</b></div></div>
      <div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table ch-table"><thead><tr><th>ID</th><th>First Name</th><th>Last Name</th><th>New Construction</th><th>Builder Name</th><th>Sale Price</th><th>Address</th><th>Cash/Loan/Assumable</th><th>Note Rate</th><th>Buydown</th><th>1st Int Rate</th><th>2nd Int Rate</th><th>3rd Int Rate</th><th>4th Int Rate</th><th>Loan Term</th><th>Fixed/ARM</th><th>Lender</th><th>Close Date</th><th></th></tr></thead><tbody>
      ${ls.map(c=>`<tr><td data-sort="${esc(c.id)}" class="cl-nowrap"><button type="button" class="adm-link rec-id" data-action="ch-edit" data-id="${esc(c.id)}" title="Open closed home ${esc(c.id)}">${esc(c.id)}</button></td><td data-sort="${esc(String(c.firstName||'').toLowerCase())}">${name(c,'firstName')}<small class="adm-muted ch-id">${esc(c.leadId)}</small></td><td data-sort="${esc(String(c.lastName||'').toLowerCase())}">${name(c,'lastName')}</td><td>${esc(c.newConstruction||'—')}</td><td>${esc(c.builder||'—')}</td>
        <td data-sort="${c.salePrice??''}">${chMoney(c.salePrice)}</td><td>${esc(c.address)}</td><td><span class="ch-fin f-${slug(c.financing)}">${esc(c.financing)}</span></td>
        <td data-sort="${c.noteRate??''}">${rate3(c.noteRate)}</td><td>${esc(c.buydown||'—')}</td>${[c.rate1,c.rate2,c.rate3,c.rate4].map(r=>`<td data-sort="${r??''}" class="cl-calc" title="Worked out from the note rate and buydown">${rate3(r)}</td>`).join('')}<td data-sort="${c.loanTerm??''}">${c.loanTerm?c.loanTerm+' yr':'—'}</td><td>${esc(c.rateType||'—')}</td><td>${esc(c.lender||'—')}</td>
        <td data-sort="${esc(c.closeDate)}">${esc(chDate(c.closeDate))}</td>
        <td class="adm-edit-col"><button type="button" class="adm-mini" data-action="ch-edit" data-id="${esc(c.id)}">Edit</button> <button type="button" class="adm-mini ghost" data-action="cp-for-home" data-id="${esc(c.id)}" title="Commission and payments for this closed home">Payment</button> <button type="button" class="adm-link danger" data-action="ch-del" data-id="${esc(c.id)}">Delete</button></td></tr>`).join('')||`<tr><td colspan="15" class="adm-empty">${all.length?'No closed homes match these filters.':'No closed homes yet. Use + Add closed home to record one.'}</td></tr>`}
      </tbody></table></div>`;}
  function chForm(){const e=A.closedEdit;if(!e)return '';const cur=e!=='new'?MockAPI.getClosed().find(c=>c.id===e):null,pre=A.closedPrefill||{},v=k=>esc(cur?(cur[k]??''):(pre[k]??''));
    const leadId=cur?cur.leadId:(pre.leadId||''),lead=leadId?(MockAPI.getLeads()||[]).find(l=>l.id===leadId):null,isCash=(cur?cur.financing:pre.financing)==='Cash';
    const opt=(list,sel,blank)=>(blank!=null?`<option value="">${blank}</option>`:'')+list.map(x=>`<option ${x===sel?'selected':''}>${esc(x)}</option>`).join('');
    const uniq=f=>[...new Set(MockAPI.getClosed().map(f).filter(Boolean))].sort();
    const builders=[...new Set([...uniq(c=>c.builder),...MockAPI.listings.map(h=>h.builder).filter(Boolean)])].sort();
    const loanDis=isCash?'disabled':'';
    return `<form class="crm-panel ch-form" id="admClosedForm"><header><h3>${cur?`Edit closed home <span class="rec-id-tag">${esc(cur.id)}</span>`:'Add a closed home'}</h3><button type="button" class="adm-link" data-action="ch-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      <label class="wide">Contact<select name="leadId"><option value="">New contact from the first and last name below</option>${chLeads().map(l=>`<option value="${esc(l.id)}" ${l.id===leadId?'selected':''}>${esc([l.lastName,l.firstName].filter(Boolean).join(', ')||l.name||l.email)}${l.email?' · '+esc(l.email):''} · ${esc(l.id)}${l.archived?' (archived)':''}</option>`).join('')}</select><small class="adm-muted">First and last name come from the contact. Pick an existing contact, or type a name to create a new contact.</small></label>
      <label>First Name<input name="firstName" maxlength="60" value="${esc(lead?lead.firstName:(pre.firstName||''))}" ${lead?'disabled':''}></label><label>Last Name<input name="lastName" maxlength="80" value="${esc(lead?lead.lastName:(pre.lastName||''))}" ${lead?'disabled':''}></label>
      <label>New Construction<select name="newConstruction">${(()=>{const n=cur?cur.newConstruction:(pre.newConstruction||'');return opt(MockAPI.dd('home.newConstruction',n),n,'—');})()}</select></label>
      <label>Builder Name<input name="builder" list="chBuilders" maxlength="120" value="${v('builder')}" placeholder="Leave blank for a resale"></label><datalist id="chBuilders">${builders.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
      <label>Sale Price<input name="salePrice" type="number" min="1000" step="1" required inputmode="numeric" value="${v('salePrice')}" placeholder="545000"></label>
      <label>Close Date<input name="closeDate" type="date" required min="1990-01-01" value="${v('closeDate')}"></label>
      <label class="wide">Address<input name="address" required maxlength="200" value="${v('address')}" placeholder="Street, city, ZIP"></label>
      <label>Cash/Loan/Assumable<select name="financing" required>${(()=>{const f=cur?cur.financing:(pre.financing||'');return opt(MockAPI.dd('home.financing',f),f,'Choose…');})()}</select></label>
      <label>Note Rate (%)<input name="noteRate" type="number" min="0" max="20" step="0.001" inputmode="decimal" value="${v('noteRate')}" placeholder="6.125" ${loanDis}></label>
      <label>Buydown<select name="buydown" ${loanDis}>${opt(MockAPI.dd('home.buydown',cur?cur.buydown:''),cur?cur.buydown||'':'','—')}</select></label>
      ${(()=>{const r=clBuydownRates(cur?cur.noteRate:'',cur?cur.buydown:'');return ['1st','2nd','3rd','4th'].map((n,i)=>`<label>${n} Int Rate<input id="chRate${i+1}" disabled value="${esc(r[i])}" title="Worked out: note rate minus the buydown for year ${i+1}"></label>`).join('');})()}
      <label>Loan Term (years)<select name="loanTerm" ${loanDis}>${(()=>{const t=cur&&cur.loanTerm!=null?String(cur.loanTerm):'';return `<option value="">—</option>`+MockAPI.dd('home.loanTerm',t).map(x=>`<option value="${esc(x)}" ${x===t?'selected':''}>${esc(x)}</option>`).join('');})()}</select></label>
      <label>Fixed/ARM<select name="rateType" ${loanDis}>${opt(MockAPI.dd('home.rateType',cur?cur.rateType:''),cur?cur.rateType:'','—')}</select></label>
      <label>Lender<select name="lender" ${loanDis}>${opt(MockAPI.dd('home.lender',cur?cur.lender:''),cur?cur.lender||'':'','—')}</select></label>
      <label>Loan Type<select name="loanType" ${loanDis} title="For Refi Opportunities. Blank = Conventional.">${opt(MockAPI.dd('loan.loanType',cur?cur.loanType:''),cur?cur.loanType||'':'','—')}</select></label>
      <label>Estimated Balance<input name="estBalance" type="number" min="0" step="1" inputmode="numeric" value="${v('estBalance')}" placeholder="Blank = estimate" ${loanDis} title="For Refi Opportunities. Blank = sale price less the default down payment, paid down since the close date."></label>
      
      </div><p class="adm-muted ch-note">Loan fields are cleared for cash purchases. Loan Type and Estimated Balance are used by Refi Opportunities (left blank, it assumes Conventional and estimates the balance). Saving moves the contact’s stage to Closed.</p><div class="crm-form-foot"><button class="adm-mini">${cur?'Save changes':'Add closed home'}</button></div></form>`;}
  function chBody(){return A.chView==='insights'?chStats():chRows();}
  function admClosed(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Closed homes are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const all=MockAPI.getClosed(),years=[...new Set(all.map(c=>c.year).filter(Boolean))].sort((a,b)=>b-a);
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}"><option value="">${label}</option>${list.map(x=>`<option ${String(A[name])===String(x)?'selected':''}>${esc(x)}</option>`).join('')}${BLANK_OPT(A[name])}</select>`;
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="admClosedFilters" onsubmit="return false"><label class="adm-search"><input name="chQ" value="${esc(A.chQ)}" placeholder="Search name, address, builder, lender, lead ID…" aria-label="Search closed homes"></label>${sel('chYear','Any year',years)}${sel('chFin','Any financing',MockAPI.CLOSED_FINANCING)}<div class="adm-range cl-view" role="group" aria-label="Closed homes view">${[['list','List'],['insights','Insights']].map(([v,l])=>`<button type="button" data-action="ch-view" data-view="${v}" class="${(A.chView||'list')===v?'on':''}" aria-pressed="${(A.chView||'list')===v}">${l}</button>`).join('')}</div></form>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="ch-edit" data-id="new">+ Add closed home</button>${imButton('closed_homes')}<button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="closed_homes">Export CSV</button></div></div>
      ${imPanel('closed_homes')}${chForm()}<div id="chResults">${chBody()}</div>`;}
  async function chDo(action,t){const id=t.dataset.id;
    if(action==='ch-view'){A.chView=t.dataset.view;paint();return true;}
    if(action==='ch-edit'){A.closedEdit=id;if(id!=='new')A.closedPrefill=null;paint();setTimeout(()=>{const f=$('#admClosedForm');(f?.elements.leadId)?.focus();f?.scrollIntoView({block:'start',behavior:'smooth'});},0);return true;}
    if(action==='ch-cancel'){A.closedEdit=null;A.closedPrefill=null;paint();return true;}
    if(action==='ch-del'){const c=MockAPI.getClosed().find(x=>x.id===id);if(!confirm(`Delete the closed home at ${c?.address||'this address'}? This cannot be undone. The lead is kept.`))return true;const res=await MockAPI.deleteClosed(id);feedback(res&&res.ok===false?res.error:'Closed home deleted.');if(A.closedEdit===id)A.closedEdit=null;paint();return true;}
    if(action==='ch-add-for-lead'){Object.assign(A,{tab:'closed',closedEdit:'new',closedPrefill:{leadId:id},chQ:'',chYear:'',chSide:'',chFin:''});paint();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    return false;}
  async function chSubmit(f){const d=Object.fromEntries(new FormData(f));if(A.closedEdit&&A.closedEdit!=='new')d.id=A.closedEdit;
    const res=await MockAPI.saveClosed(d);if(res&&res.ok===false){feedback(res.error||'Not saved.');return;}
    A.closedEdit=null;A.closedPrefill=null;feedback(d.leadId?'Closed home saved.':'Closed home saved, and a new lead was created for it.');paint();}
  function chInput(e){const el=e.target;
    const ff=el.closest('#admClosedFilters');if(ff&&el.name in A){A[el.name]=el.value;const r=$('#chResults');if(r)r.innerHTML=chBody();return true;}
    const f=el.closest('#admClosedForm');if(!f)return false;
    if(el.name==='leadId'&&e.type==='change'){const l=(MockAPI.getLeads()||[]).find(x=>x.id===el.value);['firstName','lastName'].forEach(k=>{const i=f.elements[k];i.disabled=!!l;i.value=l?(l[k]||''):'';});return true;}
    if(el.name==='financing'&&e.type==='change'){const cash=el.value==='Cash';['noteRate','buydown','loanTerm','rateType','lender','loanType','estBalance'].forEach(k=>{const i=f.elements[k];if(!i)return;i.disabled=cash;if(cash)i.value='';});return true;}
    if(el.name==='noteRate'||el.name==='buydown'){const r=clBuydownRates(f.elements.noteRate.value,f.elements.buydown.value);[1,2,3,4].forEach(i=>{const o=$('#chRate'+i);if(o)o.value=r[i-1];});return false;}
    if(el.name==='closeDate'){const y=$('#chYearOut');if(y)y.value=String(el.value||'').slice(0,4);return false;}
    return false;}
  /* ======================= Vendors: one layout for Realtor Partners, CPAs, Attorneys, Other Referral Sources =======================
     Every list: ID | Name | Email | Phone | Company | (its own columns) | Referrals | Active | Last Contacted | Comments.
     Clicking the ID or the name opens the record read-only (View); Edit switches to editing. */
  const vnPerson=(cur,companyLabel,companyField)=>{const v=k=>esc(cur?(cur[k]??''):'');return `
      <label>First Name<input name="firstName" maxlength="60" value="${v('firstName')}" autocomplete="off"></label>
      <label>Last Name<input name="lastName" maxlength="80" value="${v('lastName')}" autocomplete="off"></label>
      <label>Email<input name="email" type="email" maxlength="200" value="${v('email')}" placeholder="name@company.com" autocomplete="off"></label>
      <label>Phone<input name="phone" type="tel" maxlength="40" value="${v('phone')}" placeholder="(702) 555-0100" autocomplete="off"></label>
      <label class="wide">${companyLabel}<input name="${companyField}" maxlength="160" value="${v(companyField)}" autocomplete="off"></label>`;};
  const vnIdCell=(id,act)=>`<td data-sort="${esc(id)}"><button type="button" class="adm-link rec-id" data-action="${act}" data-id="${esc(id)}" title="Open ${esc(id)}">${esc(id)}</button></td>`;
  const vnNameCell=(x,act)=>`<td data-sort="${esc(String(x.lastName||x.name).toLowerCase())}"><button type="button" class="adm-link vn-name" data-action="${act}" data-id="${esc(x.id)}" title="Open ${esc(x.name)}"><b>${esc(x.name)}</b></button>${x.website?`<small><a href="${esc(x.website)}" target="_blank" rel="noopener">Website ↗</a></small>`:''}</td>`;
  const vnContactCells=x=>`<td>${x.email?`<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>`:'<span class="adm-muted">—</span>'}</td><td>${x.phone?`<a href="tel:${esc(x.phone.replace(/[^\d+]/g,''))}">${esc(x.phone)}</a>`:'<span class="adm-muted">—</span>'}</td>`;
  const vnNameCheck=(f,err)=>{if(!String(f.elements.firstName?.value||'').trim()&&!String(f.elements.lastName?.value||'').trim()){err.hidden=false;err.textContent='Enter the first and last name.';f.elements.firstName.focus();return false;}return true;};
  const vnFullName=d=>[d.firstName,d.lastName].map(x=>String(x||'').trim()).filter(Boolean).join(' ');
  /* ======================= Admin → Realtor Partners ======================= */
  const rpDaysAgo=d=>{if(!d)return null;const t=new Date(),today=Date.UTC(t.getFullYear(),t.getMonth(),t.getDate());return Math.round((today-Date.parse(d+'T00:00:00Z'))/864e5);};
  const fmtDate=d=>{const [y,m,dd]=String(d).split('-').map(Number);return y?new Date(Date.UTC(y,m-1,dd)).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'';};
  const rpAgo=n=>n==null?'':n<=0?'today':n===1?'yesterday':n<60?n+' days ago':n<730?Math.round(n/30.4)+' months ago':Math.round(n/365)+' years ago';
  function rpFiltered(){const q=String(A.rpQ||'').toLowerCase().trim();
    return MockAPI.getPartners().filter(p=>(!q||[p.id,p.name,p.email,p.phone,p.brokerage,p.state,p.comments].join(' ').toLowerCase().includes(q))&&(!A.rpState||p.state===A.rpState)
      &&(!A.rpActive||(A.rpActive==='Active')===p.active)&&(!A.rpLR||p.listReports===A.rpLR));}
  function rpRows(){const ls=rpFiltered(),all=MockAPI.getPartners();
    if(!all.length)return `<p class="crm-empty big">No realtor partners yet. Click <b>+ Add partner</b> to add the first one.</p>`;
    const stale=ls.filter(p=>p.active&&(rpDaysAgo(p.lastContacted)==null||rpDaysAgo(p.lastContacted)>30)).length;
    return `<div class="ch-kpis"><div><span>PARTNERS</span><b>${ls.length}</b>${ls.length<all.length?`<small>of ${all.length}</small>`:''}</div><div><span>ACTIVE</span><b>${ls.filter(p=>p.active).length}</b></div><div><span>LISTREPORTS ACCEPTED</span><b>${ls.filter(p=>p.listReports==='Yes').length}</b></div><div><span>ACTIVE, NOT CONTACTED IN 30 DAYS</span><b>${stale}</b></div></div>
      ${ls.length?`<div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table rp-table"><thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Brokerage</th><th>State</th><th>ListReports Accepted</th><th>Referrals</th><th>Active</th><th>Last Contacted</th><th>Comments</th><th></th></tr></thead><tbody>
      ${ls.map(p=>{const n=rpDaysAgo(p.lastContacted);return `<tr class="${p.active?'':'rp-inactive'}">${vnIdCell(p.id,'rp-edit')}${vnNameCell(p,'rp-edit')}${vnContactCells(p)}<td>${esc(p.brokerage||'—')}</td><td>${esc(p.state||'—')}</td>
        <td data-sort="${p.listReports}"><span class="rp-pill lr-${slug(p.listReports)}">${esc(p.listReports)}</span></td>${refCountCell(p.id)}
        <td data-sort="${p.active?1:0}"><span class="rp-pill ${p.active?'on':'off'}">${p.active?'Active':'Inactive'}</span></td>
        <td data-sort="${esc(p.lastContacted||'0000')}">${p.lastContacted?`${esc(fmtDate(p.lastContacted))}<small class="adm-muted rp-ago ${p.active&&n>30?'late':''}">${rpAgo(n)}</small>`:'<span class="adm-muted">Never</span>'}</td>
        <td class="rp-comments">${p.comments?`<span title="${esc(p.comments)}">${esc(p.comments)}</span>`:'<span class="adm-muted">—</span>'}</td>
        <td class="rp-actions"><button type="button" class="adm-link" data-action="rp-contacted" data-id="${esc(p.id)}" title="Set Last Contacted to today">Contacted today</button><button type="button" class="adm-link" data-action="rp-edit" data-id="${esc(p.id)}">Edit</button><button type="button" class="adm-link danger" data-action="rp-del" data-id="${esc(p.id)}">Delete</button></td></tr>`;}).join('')}
      </tbody></table></div>`:`<p class="crm-empty">No partners match these filters.</p>`}`;}
  function rpForm(){const e=A.rpEdit;if(!e)return '';const cur=e!=='new'?MockAPI.getPartners().find(p=>p.id===e):null,ch=MockAPI.partnerChoices(),v=k=>esc(cur?(cur[k]??''):'');
    const today=new Date(),max=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    const st=cur?cur.state:'NV',lr=cur?cur.listReports:'Not asked',act=cur?cur.active:true;
    return `<form class="crm-panel ch-form" id="admPartnerForm" novalidate><header><h3>${cur?`Edit ${esc(cur.name)} <small class="adm-muted">${esc(cur.id)}</small>`:'Add a realtor partner'}</h3><button type="button" class="adm-link" data-action="rp-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      ${vnPerson(cur,'Brokerage','brokerage')}
      <label>State<select name="state"><option value="">—</option>${ch.states.map(x=>`<option ${x===st?'selected':''}>${x}</option>`).join('')}</select></label>
      <label>ListReports Accepted<select name="listReports">${ch.listReports.map(x=>`<option ${x===lr?'selected':''}>${x}</option>`).join('')}</select></label>
      <label>Active<select name="active"><option value="Yes" ${act?'selected':''}>Yes</option><option value="No" ${act?'':'selected'}>No</option></select></label>
      <label>Last Contacted<input name="lastContacted" type="date" max="${max}" min="2000-01-01" value="${v('lastContacted')}"></label>
      <label class="wide">Comments<textarea name="comments" rows="3" maxlength="2000" placeholder="Notes about this partner">${v('comments')}</textarea></label>
      </div><p class="auth-error" role="alert" hidden></p><div class="crm-form-foot"><button class="adm-mini">${cur?'Save changes':'Add partner'}</button></div></form>`;}
  function admPartners(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Realtor partners are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const ch=MockAPI.partnerChoices(),used=[...new Set(MockAPI.getPartners().map(p=>p.state).filter(Boolean))].sort();
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}"><option value="">${label}</option>${list.map(x=>`<option ${String(A[name]||'')===String(x)?'selected':''}>${esc(x)}</option>`).join('')}</select>`;
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="admPartnerFilters" onsubmit="return false"><label class="adm-search"><input name="rpQ" value="${esc(A.rpQ||'')}" placeholder="Search ID, name, email, phone, brokerage…" aria-label="Search realtor partners"></label>${sel('rpState','Any state',used)}${sel('rpActive','Active or not',['Active','Inactive'])}${sel('rpLR','ListReports',ch.listReports)}</form>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="rp-edit" data-id="new">+ Add partner</button>${imButton('realtor_partners')}<button type="button" class="adm-mini ghost" data-action="rp-export">Export CSV</button></div></div>
      ${imPanel('realtor_partners')}${rpForm()}<div id="rpResults">${rpRows()}</div>`;}
  async function rpDo(action,t){const id=t.dataset.id;
    if(action==='rp-edit'){A.rpEdit=id;paint();setTimeout(()=>{const f=$('#admPartnerForm');f?.elements.firstName?.focus();f?.scrollIntoView({block:'start',behavior:'smooth'});},0);return true;}
    if(action==='rp-cancel'){A.rpEdit=null;paint();return true;}
    if(action==='rp-del'){const p=MockAPI.getPartners().find(x=>x.id===id);if(!confirm(`Delete ${p?.name||'this partner'} from Realtor partners? This cannot be undone.`))return true;const res=await MockAPI.deletePartner(id);feedback(res&&res.ok===false?res.error:'Partner deleted.');if(A.rpEdit===id)A.rpEdit=null;paint();return true;}
    if(action==='rp-contacted'){t.disabled=true;const res=await MockAPI.partnerContacted(id);feedback(res&&res.ok===false?res.error:'Last Contacted set to today.');paint();return true;}
    if(action==='rp-export'){const rows=rpFiltered().map(p=>({ID:p.id,'First Name':p.firstName,'Last Name':p.lastName,Email:p.email,Phone:p.phone,Brokerage:p.brokerage,State:p.state,'ListReports Accepted':p.listReports,Active:p.active?'Yes':'No','Last Contacted':p.lastContacted,Comments:p.comments}));download('sos-realtor-partners.csv',toCSV(rows),'text/csv');feedback(`Exported ${rows.length} partner${rows.length===1?'':'s'}.`);return true;}
    return false;}
  async function rpSubmit(f){const d=Object.fromEntries(new FormData(f)),err=$('.auth-error',f);if(A.rpEdit&&A.rpEdit!=='new')d.id=A.rpEdit;
    if(!vnNameCheck(f,err))return;d.name=vnFullName(d);
    const btn=$('.crm-form-foot button',f);btn.disabled=true;let res;try{res=await MockAPI.savePartner(d);}finally{btn.disabled=false;}
    if(res&&res.ok===false){err.hidden=false;err.textContent=res.error||'Not saved.';return;}
    const added=!d.id;A.rpEdit=null;feedback(added?`${d.name} added to Realtor partners${res&&res.id?' as '+res.id:''}.`:'Partner saved.');paint();}
  function rpInput(e){const el=e.target,ff=el.closest&&el.closest('#admPartnerFilters');if(!ff||!el.name)return false;if(A[el.name]===el.value)return true;A[el.name]=el.value;const r=$('#rpResults');if(r)r.innerHTML=rpRows();return true;}
  /* Filters: "(Blank)" in a drop-down finds records where that field is empty. */
  const BLANK='__blank__',BLANK_OPT=v=>`<option value="${BLANK}" ${v===BLANK?'selected':''}>(Blank)</option>`;
  const isBlankVal=v=>v==null||(Array.isArray(v)?!v.length:String(v).trim()===''||String(v).trim()==='—');
  const fMatch=(f,v)=>!f||(f===BLANK?isBlankVal(v):String(v??'')===String(f));
  /* ======================= Admin → Vendors: CPAs and Attorneys ======================= */
  const VD={cpa:{tab:'cpas',one:'CPA',a:'a CPA',many:'CPAs',spec:'Specialty (tax, 1031, bookkeeping…)',specL:'Specialty',firmL:'Firm'},attorney:{tab:'attorneys',one:'attorney',a:'an attorney',many:'Attorneys',spec:'Practice area (real estate, estate planning…)',specL:'Practice area',firmL:'Firm'},
    referrer:{tab:'referrers',one:'referral source',a:'a referral source',many:'Other Referral Sources',spec:'How you know them (friend, neighbor, coworker…)',specL:'How you know them',firmL:'Company'}};
  const vdKind=()=>A.tab==='attorneys'?'attorney':A.tab==='referrers'?'referrer':'cpa';
  function vdFiltered(kind){const f=A.vd?.[kind]||{},q=String(f.q||'').toLowerCase().trim();
    return MockAPI.getVendors(kind).filter(v=>(!q||[v.id,v.name,v.firstName,v.lastName,v.firm,v.specialty,v.phone,v.email,v.city,v.state,v.comments].join(' ').toLowerCase().includes(q))&&(!f.active||(f.active==='Active')===v.active));}
  function vdRows(kind){const k=VD[kind],ls=vdFiltered(kind),all=MockAPI.getVendors(kind);
    if(!all.length)return `<p class="crm-empty big">No ${k.many} yet. Click <b>+ Add ${k.one}</b> to add the first one.</p>`;
    const stale=ls.filter(v=>v.active&&(rpDaysAgo(v.lastContacted)==null||rpDaysAgo(v.lastContacted)>90)).length;
    return `<div class="ch-kpis"><div><span>${k.many.toUpperCase()}</span><b>${ls.length}</b>${ls.length<all.length?`<small>of ${all.length}</small>`:''}</div><div><span>ACTIVE</span><b>${ls.filter(v=>v.active).length}</b></div><div><span>ACTIVE, NOT CONTACTED IN 90 DAYS</span><b>${stale}</b></div></div>
      ${ls.length?`<div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table vd-table"><thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>${k.firmL}</th><th>${k.specL}</th><th>City, State</th><th>Referrals</th><th>Active</th><th>Last Contacted</th><th>Comments</th><th></th></tr></thead><tbody>
      ${ls.map(v=>{const n=rpDaysAgo(v.lastContacted);return `<tr class="${v.active?'':'rp-inactive'}">${vnIdCell(v.id,'vd-edit')}${vnNameCell(v,'vd-edit')}${vnContactCells(v)}
        <td>${esc(v.firm||'—')}</td><td>${esc(v.specialty||'—')}</td><td>${esc([v.city,v.state].filter(Boolean).join(', ')||'—')}</td>${refCountCell(v.id)}<td data-sort="${v.active?1:0}"><span class="rp-pill ${v.active?'on':'off'}">${v.active?'Active':'Inactive'}</span></td>
        <td data-sort="${esc(v.lastContacted||'0000')}">${v.lastContacted?`${esc(fmtDate(v.lastContacted))}<small class="adm-muted rp-ago ${v.active&&n>90?'late':''}">${rpAgo(n)}</small>`:'<span class="adm-muted">Never</span>'}</td>
        <td class="rp-comments">${v.comments?`<span title="${esc(v.comments)}">${esc(v.comments)}</span>`:'<span class="adm-muted">—</span>'}</td>
        <td class="rp-actions"><button type="button" class="adm-link" data-action="vd-contacted" data-id="${esc(v.id)}" title="Set Last Contacted to today">Contacted today</button><button type="button" class="adm-link" data-action="vd-edit" data-id="${esc(v.id)}">Edit</button><button type="button" class="adm-link danger" data-action="vd-del" data-id="${esc(v.id)}">Delete</button></td></tr>`;}).join('')}
      </tbody></table></div>`:`<p class="crm-empty">No ${k.many} match these filters.</p>`}`;}
  function vdForm(kind){const e=A.vdEdit,k=VD[kind];if(!e)return '';const cur=e!=='new'?MockAPI.getVendors(kind).find(v=>v.id===e):null,ch=MockAPI.partnerChoices(),v=x=>esc(cur?(cur[x]??''):'');
    const today=new Date(),max=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`,st=cur?cur.state:(kind==='referrer'?'':'NV'),act=cur?cur.active:true;
    return `<form class="crm-panel ch-form" id="admVendorForm" data-kind="${kind}" novalidate><header><h3>${cur?`Edit ${esc(cur.name)} <small class="adm-muted">${esc(cur.id)}</small>`:`Add ${k.a}`}</h3><button type="button" class="adm-link" data-action="vd-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      ${vnPerson(cur,k.firmL,'firm')}
      <label>${k.specL}<input name="specialty" maxlength="160" value="${v('specialty')}" placeholder="${esc(k.spec.replace(/^[^(]*\(|\)$/g,''))}"></label>
      <label>City<input name="city" maxlength="80" value="${v('city')}"></label>
      <label>State<select name="state"><option value="">—</option>${ch.states.map(x=>`<option ${x===st?'selected':''}>${x}</option>`).join('')}</select></label>
      <label>Website<input name="website" maxlength="300" value="${v('website')}" placeholder="firm.com"></label>
      <label>Active<select name="active"><option value="Yes" ${act?'selected':''}>Yes</option><option value="No" ${act?'':'selected'}>No</option></select></label>
      <label>Last Contacted<input name="lastContacted" type="date" max="${max}" min="2000-01-01" value="${v('lastContacted')}"></label>
      <label class="wide">Comments<textarea name="comments" rows="3" maxlength="2000">${v('comments')}</textarea></label>
      </div><p class="auth-error" role="alert" hidden></p><div class="crm-form-foot"><button class="adm-mini">${cur?'Save changes':`Add ${k.one}`}</button></div></form>`;}
  function admVendors(kind){if(DataPorts.mode!=='database')return `<p class="crm-empty big">${VD[kind].many} are saved in the database. Sign in as an admin on the live site.</p>`;
    const f=A.vd?.[kind]||{},k=VD[kind];
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="admVendorFilters" data-kind="${kind}" onsubmit="return false"><label class="adm-search"><input name="q" value="${esc(f.q||'')}" placeholder="Search name, firm, phone, email…" aria-label="Search ${k.many}"></label><select name="active" aria-label="Active or not"><option value="">Active or not</option>${['Active','Inactive'].map(x=>`<option ${f.active===x?'selected':''}>${x}</option>`).join('')}</select></form>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="vd-edit" data-id="new">+ Add ${k.one}</button><button type="button" class="adm-mini ghost" data-action="vd-export">Export CSV</button></div></div>
      ${vdForm(kind)}<div id="vdResults">${vdRows(kind)}</div>`;}
  async function vdDo(action,t){const id=t.dataset.id,kind=vdKind(),k=VD[kind];
    if(action==='vd-edit'){A.vdEdit=id;paint();setTimeout(()=>{const f=$('#admVendorForm');f?.elements.firstName?.focus();f?.scrollIntoView({block:'start',behavior:'smooth'});},0);return true;}
    if(action==='vd-cancel'){A.vdEdit=null;paint();return true;}
    if(action==='vd-del'){const v=MockAPI.getVendors(kind).find(x=>x.id===id);if(!confirm(`Delete ${v?.name||'this '+k.one} from ${k.many}? This cannot be undone.`))return true;const res=await MockAPI.deleteVendor(id);feedback(res&&res.ok===false?res.error:`${v?.name||'Entry'} deleted.`);if(A.vdEdit===id)A.vdEdit=null;paint();return true;}
    if(action==='vd-contacted'){t.disabled=true;const res=await MockAPI.vendorContacted(id);feedback(res&&res.ok===false?res.error:'Last Contacted set to today.');paint();return true;}
    if(action==='vd-export'){const rows=vdFiltered(kind).map(v=>({ID:v.id,'First Name':v.firstName,'Last Name':v.lastName,[k.firmL]:v.firm,[k.specL]:v.specialty,Phone:v.phone,Email:v.email,City:v.city,State:v.state,Website:v.website,Active:v.active?'Yes':'No','Last Contacted':v.lastContacted,Comments:v.comments}));download(`sos-${k.tab}.csv`,toCSV(rows),'text/csv');feedback(`Exported ${rows.length}.`);return true;}
    return false;}
  async function vdSubmit(f){const kind=f.dataset.kind,k=VD[kind],d=Object.fromEntries(new FormData(f)),err=$('.auth-error',f);d.kind=kind;if(A.vdEdit&&A.vdEdit!=='new')d.id=A.vdEdit;
    if(!vnNameCheck(f,err))return;d.name=vnFullName(d);
    const btn=$('.crm-form-foot button',f);btn.disabled=true;let res;try{res=await MockAPI.saveVendor(d);}finally{btn.disabled=false;}
    if(res&&res.ok===false){err.hidden=false;err.textContent=res.error||'Not saved.';return;}
    const added=!d.id;A.vdEdit=null;feedback(added?`${d.name} added to ${k.many}${res&&res.id?' as '+res.id:''}.`:'Saved.');paint();}
  function vdInput(e){const el=e.target,ff=el.closest&&el.closest('#admVendorFilters');if(!ff||!el.name)return false;const kind=ff.dataset.kind;A.vd=A.vd||{};A.vd[kind]=A.vd[kind]||{};if(A.vd[kind][el.name]===el.value)return true;A.vd[kind][el.name]=el.value;const r=$('#vdResults');if(r)r.innerHTML=vdRows(kind);return true;}
  /* ======================= Admin → Closed Loans ======================= */
  const clPct=n=>n==null?'—':(+n.toFixed(3))+'%';
  const clCents=n=>n==null?'—':'$'+Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  /* [key, column header, how to show it] in the order asked for. */
  const CL_COLS=[['internalLoanNo','Internal Loan Number'],['externalLoanNo','External Loan Number (Lender)'],['loanOfficer','Loan Officer'],['company','Company'],['lender','Lender'],['realtor','Realtor'],['realtorPhone','Realtor Phone'],['realtorEmail','Realtor Email','email'],['state','State'],['city','City'],['county','County'],['zip','Zip Code'],['address','Property Address','wide'],['interestRate','Interest Rate','pct'],['salePrice','Sale Price','money'],['appraisedValue','Appraised Value','money'],['appraisalWaiver','Appraisal Waiver'],['currentValue','Current Market Value','money'],['downPayment','Down Payment','money'],['loanAmount','Loan Amount','money'],['outstandingBalance','Outstanding Loan Amount','money'],['ltv','Current LTV','pct'],['miPayment','MI Payment','cents'],['loanType','Loan Type'],['loanPurpose','Loan Purpose'],['occupancy','Occupancy Type'],['structure','House Structure'],['newConstruction','New Construction'],['builderName','Builder Name'],['loanTerm','Loan Term','term'],['rateType','Fixed/ARM'],['buydown','Buydown Type'],['rate1','1st Int Rate','pct'],['rate2','2nd Int Rate','pct'],['rate3','3rd Int Rate','pct'],['rate4','4th Int Rate','pct'],['channel','NDC/Broker/Loan Factory'],['compPaid','BPC/LPC Paid'],['creditScoreAtClose','Credit Score as of Close Date','num'],['closingDate','Closing/Signing Date','date'],['fundingDate','Funding Date','date']];
  function clCell(c,[k,,kind]){const v=c[k];if(v==null||v==='')return `<td${kind&&kind!=='wide'&&kind!=='email'?` data-sort=""`:''}>—</td>`;
    if(kind==='money')return `<td data-sort="${v}" class="cl-num">${usd(v)}</td>`;if(kind==='cents')return `<td data-sort="${v}" class="cl-num">${clCents(v)}</td>`;
    if(kind==='pct')return `<td data-sort="${v}" class="cl-num">${/^(interestRate|rate[1-4])$/.test(k)?rate3(v):clPct(v)}</td>`;if(kind==='term')return `<td data-sort="${v}">${v} yr</td>`;if(kind==='num')return `<td data-sort="${v}">${v}</td>`;
    if(kind==='date')return `<td data-sort="${esc(v)}" class="cl-nowrap">${esc(chDate(v))}</td>`;if(kind==='email')return `<td><a href="mailto:${esc(v)}">${esc(v)}</a></td>`;
    return `<td${kind==='wide'?' class="cl-wide"':''}>${esc(v)}</td>`;}
  function clFiltered(){const q=A.clQ.toLowerCase();return MockAPI.getClosedLoans().filter(c=>(!q||[c.id,c.firstName,c.lastName,c.leadId,...(c.coBorrowers||[]).map(b=>b.name+' '+b.leadId),c.internalLoanNo,c.externalLoanNo,c.address,c.city,c.lender,c.loanOfficer,c.company,c.realtor,c.builderName].join(' ').toLowerCase().includes(q))&&fMatch(A.clYear,c.year)&&fMatch(A.clType,c.loanType)&&fMatch(A.clPurpose,c.loanPurpose)&&fMatch(A.clLo,c.loanOfficer));}
  function clRows(){const ls=clFiltered(),all=MockAPI.getClosedLoans(),vol=ls.reduce((t,c)=>t+(c.loanAmount||0),0),rated=ls.filter(c=>c.interestRate!=null),ltvs=ls.filter(c=>c.ltv!=null);
    const name=(c,k)=>c.leadMissing?`<span class="adm-muted" title="The linked contact no longer exists">Contact removed</span>`:`<button type="button" class="tk-lead ch-name" data-action="crm-open-task-lead" data-id="${esc(c.leadId)}" title="Open contact ${esc(c.leadId)}">${esc(c[k]||'—')}</button>`;
    return `<div class="ch-kpis"><div><span>CLOSED LOANS</span><b>${ls.length}</b>${ls.length<all.length?`<small>of ${all.length}</small>`:''}</div><div><span>LOAN VOLUME</span><b>${usd(vol)}</b></div><div><span>AVERAGE RATE</span><b>${rated.length?rate3(rated.reduce((t,c)=>t+c.interestRate,0)/rated.length):'—'}</b></div><div><span>AVERAGE CURRENT LTV</span><b>${ltvs.length?clPct(Math.round(ltvs.reduce((t,c)=>t+c.ltv,0)/ltvs.length*10)/10):'—'}</b></div></div>
      <div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table cl-table"><thead><tr><th>ID</th><th>First Name</th><th>Last Name</th>${CL_COLS.map(c=>`<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>
      ${ls.map(c=>`<tr><td data-sort="${esc(c.id)}" class="cl-nowrap"><button type="button" class="adm-link rec-id" data-action="cl-edit" data-id="${esc(c.id)}" title="Open closed loan ${esc(c.id)}">${esc(c.id)}</button></td><td data-sort="${esc(String(c.firstName||'').toLowerCase())}">${name(c,'firstName')}<small class="adm-muted ch-id">${esc(c.leadId)}</small></td><td data-sort="${esc(String(c.lastName||'').toLowerCase())}">${name(c,'lastName')}${(c.coBorrowers||[]).length?`<small class="cl-cob-list">${c.coBorrowers.map(b=>`+ <button type="button" class="adm-link" data-action="crm-open-task-lead" data-id="${esc(b.leadId)}" title="Co-borrower (${esc(b.relationship)}), contact ${esc(b.leadId)}">${esc(b.name)}</button> <span class="adm-muted">${esc(b.relationship)}</span>`).join('<br>')}</small>`:''}</td>${CL_COLS.map(col=>clCell(c,col)).join('')}
        <td class="adm-edit-col cl-nowrap"><button type="button" class="adm-mini" data-action="cl-edit" data-id="${esc(c.id)}">Edit</button> <button type="button" class="adm-mini ghost" data-action="lp-for-loan" data-id="${esc(c.id)}" title="Compensation and payments for this closed loan">Payment</button> <button type="button" class="adm-link danger" data-action="cl-del" data-id="${esc(c.id)}">Delete</button></td></tr>`).join('')||`<tr><td colspan="${CL_COLS.length+4}" class="adm-empty">${all.length?'No closed loans match these filters.':'No closed loans yet. Use + Add closed loan to record one.'}</td></tr>`}
      </tbody></table></div>`;}
  function clBody(){return A.clView==='insights'?clStats():clRows();}
  /* Insights: records grouped several ways, using the same search and filters as the list. Shared by
     Closed loans and Closed homes. o: amt (dollars per record), rate (percent or null), year, words, cards. */
  function insightsView(ls,all,o){const w=o.words;
    if(!ls.length)return `<p class="crm-empty big">${all.length?`No ${w.plural} match these filters.`:`No ${w.plural} yet. Import or add ${w.plural} to see insights.`}</p>`;
    const amt=c=>Number(o.amt(c))||0,vol=ls.reduce((t,c)=>t+amt(c),0),avg=a=>a.length?a.reduce((t,x)=>t+x,0)/a.length:null;
    const rateOf=c=>{const r=o.rate(c);return r==null||r===''?null:Number(r);};
    const rates=ls.map(rateOf).filter(r=>r!=null),r2=n=>n==null?'—':rate3(n);
    const short=n=>n>=1e6?'$'+(n/1e6).toFixed(n>=1e8?0:1).replace(/\.0$/,'')+'M':n>=1e3?'$'+Math.round(n/1e3)+'K':usd(n);
    const group=(fn,order)=>{const m=new Map();for(const c of ls){const k=String(fn(c)??'').trim()||'Not set';if(!m.has(k))m.set(k,[]);m.get(k).push(c);}
      const rows=[...m].map(([k,cs])=>({k,n:cs.length,vol:cs.reduce((t,c)=>t+amt(c),0),priced:cs.filter(c=>amt(c)>0).length,rate:avg(cs.map(rateOf).filter(r=>r!=null))}));
      const ns=r=>r.k==='Not set'?1:0;
      if(order==='key-desc')rows.sort((a,b)=>ns(a)-ns(b)||b.k.localeCompare(a.k));else if(order==='key')rows.sort((a,b)=>ns(a)-ns(b)||a.k.localeCompare(b.k,undefined,{numeric:true}));else if(Array.isArray(order))rows.sort((a,b)=>ns(a)-ns(b)||((order.indexOf(a.k)+1||99)-(order.indexOf(b.k)+1||99))||b.vol-a.vol);else rows.sort((a,b)=>ns(a)-ns(b)||b.vol-a.vol||b.n-a.n);
      return rows;};
    const card=(title,rows,label,wide)=>{const top=Math.max(...rows.map(r=>r.vol),1);
      return `<section class="crm-panel cl-ins-card${wide?' wide':''}"><header><h3>${title}</h3><span class="adm-muted">${rows.filter(r=>r.k!=='Not set').length} ${rows.length===1?'group':'groups'}</span></header>
      <div class="cl-ins-scroll"><table class="adm-table cl-ins-table"><thead><tr><th>${label}</th><th class="cl-num">${w.count}</th><th class="cl-num">Volume</th><th>Share of volume</th><th class="cl-num">${w.avgAmt}</th><th class="cl-num">${w.avgRate}</th></tr></thead><tbody>
      ${rows.map(r=>`<tr${r.k==='Not set'?' class="cl-ins-unset"':''}><td>${esc(r.k)}</td><td class="cl-num">${r.n}</td><td class="cl-num">${usd(r.vol)}</td><td><span class="cl-ins-share"><span class="cl-ins-bar"><i style="width:${Math.max(r.vol/top*100,r.vol?2:0).toFixed(1)}%"></i></span><small>${vol?Math.round(r.vol/vol*1000)/10:0}%</small></span></td><td class="cl-num">${r.priced?usd(r.vol/r.priced):'—'}</td><td class="cl-num">${r2(r.rate)}</td></tr>`).join('')}
      </tbody></table></div></section>`;};
    const years=group(o.year,'key'),ytop=Math.max(...years.filter(r=>r.k!=='Not set').map(r=>r.vol),1),priced=ls.filter(c=>amt(c)>0).length;
    const chart=`<section class="crm-panel cl-ins-card wide"><header><h3>${w.chart}</h3><span class="adm-muted">${w.dateName}</span></header><div class="cl-ins-chart">
      ${years.filter(r=>r.k!=='Not set').map(r=>`<div class="cl-ins-col" title="${esc(r.k)}: ${r.n} ${r.n===1?w.one:w.plural}, ${usd(r.vol)}"><b>${short(r.vol)}</b><span style="height:${Math.max(r.vol/ytop*100,2).toFixed(1)}%"></span><em>${esc(r.k)}</em><small>${r.n}</small></div>`).join('')}</div></section>`;
    return `<div class="ch-kpis"><div><span>${w.kCount}</span><b>${ls.length}</b>${ls.length<all.length?`<small>of ${all.length}</small>`:''}</div><div><span>${w.kVol}</span><b>${usd(vol)}</b></div><div><span>${w.kAvg}</span><b>${priced?usd(vol/priced):'—'}</b></div><div><span>${w.kRate}</span><b>${r2(avg(rates))}</b></div></div>
      <p class="adm-muted cl-ins-note">Uses the search and filters above. ${w.note}</p>
      <div class="cl-ins-grid">${chart}
      ${card('By year',group(o.year,'key-desc'),'Year')}
      ${o.cards.filter(Boolean).map(([t,fn,label,order])=>card(t,group(fn,order),label)).join('')}
      </div>`;}
  const rateBand=r=>{if(r==null||r==='')return '';const lo=Math.floor(Number(r)*2)/2;return `${lo.toFixed(2)}–${(lo+0.49).toFixed(2)}%`;};
  function clStats(){const ls=clFiltered();
    return insightsView(ls,MockAPI.getClosedLoans(),{amt:c=>c.loanAmount,rate:c=>c.interestRate,year:c=>c.year||String(c.closingDate||'').slice(0,4),
      words:{one:'loan',plural:'closed loans',count:'Loans',avgAmt:'Avg loan',avgRate:'Avg rate',kCount:'CLOSED LOANS',kVol:'LOAN VOLUME',kAvg:'AVERAGE LOAN',kRate:'AVERAGE RATE',chart:'Loan volume by year',dateName:'Closing/signing date',note:'Volume is the loan amount at closing. Average rate is the note rate.'},
      cards:[['By state',c=>c.state,'State'],['By loan officer',c=>c.loanOfficer,'Loan officer'],['By company',c=>c.company,'Company'],['By lender',c=>c.lender,'Lender'],
        ['By loan purpose',c=>c.loanPurpose,'Loan purpose',MockAPI.LOAN_PURPOSES||[]],['By occupancy type',c=>c.occupancy,'Occupancy',MockAPI.OCCUPANCY_TYPES||[]],['By interest rate',c=>rateBand(c.interestRate),'Interest rate','key'],
        ls.some(c=>c.newConstruction==='Yes'||c.builderName)?['By builder (new construction)',c=>c.builderName||(c.newConstruction==='Yes'?'':'Not new construction'),'Builder']:null]});}
  function chStats(){const ls=chFiltered();
    const PRICE=[[300000,'Under $300K'],[400000,'$300K–$399K'],[500000,'$400K–$499K'],[750000,'$500K–$749K'],[1000000,'$750K–$999K'],[Infinity,'$1M and up']];
    const priceBand=p=>p==null||p===''?'':PRICE.find(([max])=>Number(p)<max)[1];
    const zip=a=>(String(a||'').match(/\b(\d{5})(?:-\d{4})?\s*$/)||[])[1]||'';
    return insightsView(ls,MockAPI.getClosed(),{amt:c=>c.salePrice,rate:c=>c.financing==='Cash'?null:c.noteRate,year:c=>String(c.closeDate||'').slice(0,4),
      words:{one:'home',plural:'closed homes',count:'Homes',avgAmt:'Avg price',avgRate:'Avg note rate',kCount:'CLOSINGS',kVol:'SALES VOLUME',kAvg:'AVERAGE PRICE',kRate:'AVERAGE NOTE RATE',chart:'Sales volume by year',dateName:'Close date',note:'Volume is the sale price. Average note rate counts only homes bought with a loan or an assumption.'},
      cards:[['By Cash/Loan/Assumable',c=>c.financing,'Financing',MockAPI.CLOSED_FINANCING||[]],['By new construction',c=>c.newConstruction,'New construction',['Yes','No']],
        ['By builder',c=>c.builder||(c.newConstruction==='No'?'Resale':''),'Builder'],['By price range',c=>priceBand(c.salePrice),'Sale price',PRICE.map(x=>x[1])],
        ls.some(c=>zip(c.address))?['By ZIP code',c=>zip(c.address),'ZIP code']:null,
        ['By lender',c=>c.financing==='Cash'?'Cash (no lender)':c.lender,'Lender'],['By note rate',c=>c.financing==='Cash'?'Cash (no loan)':rateBand(c.noteRate),'Note rate','key'],
        ['By Fixed/ARM',c=>c.financing==='Cash'?'Cash (no loan)':c.rateType,'Fixed/ARM',['Fixed','ARM']],['By loan term',c=>c.financing==='Cash'?'Cash (no loan)':(c.loanTerm?c.loanTerm+' years':''),'Loan term','key'],
        ['By buydown',c=>c.financing==='Cash'?'Cash (no loan)':c.buydown,'Buydown']]});}
  function clLtvPreview(f){const n=k=>{const v=String(f.elements[k]?.value||'').replace(/[$,\s]/g,'');return v===''?null:Number(v);};
    const bal=n('outstandingBalance'),cur=n('currentValue'),loan=n('loanAmount'),base=[n('salePrice'),n('appraisedValue')].filter(v=>v>0);
    const v=bal!=null&&cur?bal/cur*100:loan!=null&&base.length?loan/Math.min(...base)*100:null;return v==null||!isFinite(v)?'':String(Math.round(v*100)/100);}
  /* Typing an LTV fills in the amount it is worked out from: the outstanding loan amount when the current market
     value and outstanding amount are both in use, otherwise the loan amount (from the lower of sale price and appraised value). */
  function clLtvApply(f){const n=k=>{const v=String(f.elements[k]?.value||'').replace(/[$,\s]/g,'');return v===''?null:Number(v);},l=n('ltv');if(l==null||!(l>0))return;
    if(n('outstandingBalance')!=null&&n('currentValue')){f.elements.outstandingBalance.value=Math.round(n('currentValue')*l/100);return;}
    const base=[n('salePrice'),n('appraisedValue')].filter(v=>v>0);if(!base.length){feedback('Enter the sale price or appraised value first, so the loan amount can be worked out from the LTV.');return;}
    f.elements.loanAmount.value=Math.round(Math.min(...base)*l/100);}
  /* 1st–4th year rates: the same rule as the server (closed-loans.js buydownRates). */
  function clBuydownRates(rate,buydown){if(rate===''||rate==null||isNaN(Number(rate)))return ['','','',''];const r=Number(rate),b=String(buydown||'').trim().toLowerCase();let st=[];
    if(b&&!/^(none|no|n\/a|permanent|perm|0)$/.test(b)){const m=b.match(/^(\d+(?:\.\d+)?)(?:\s*[-/]\s*(\d+(?:\.\d+)?))?(?:\s*[-/]\s*(\d+(?:\.\d+)?))?(?:\s*[-/]\s*(\d+(?:\.\d+)?))?(?:\s*buy\s*-?down)?$/);if(!m)return ['','','',''];st=[m[1],m[2],m[3],m[4]].map(x=>x==null?0:Number(x));}
    return [0,1,2,3].map(i=>rate3(Math.max(0,Math.round((r-(st[i]||0))*1000)/1000)));}
  function clRatePreview(f){const v=clBuydownRates(f.elements.interestRate?.value,f.elements.buydown?.value);['clRate1','clRate2','clRate3','clRate4'].forEach((id,i)=>{const o=$('#'+id);if(o)o.value=v[i];});}
  function clWipePanel(){const w=A.clWipe,x=`<button type="button" class="adm-link" data-action="cl-wipe">`;if(w.loading)return `<section class="crm-panel crm-wipe"><p>Counting closed loans…</p></section>`;
    if(w.error)return `<section class="crm-panel crm-wipe"><header><h3>Delete all closed loans</h3>${x}Close</button></header><p class="auth-error">${esc(w.error)}</p></section>`;
    if(w.done)return `<section class="crm-panel crm-wipe done"><header><h3>Closed loans deleted</h3>${x}Close</button></header><p><b>${w.done.deleted}</b> closed loan${w.done.deleted===1?'':'s'} deleted${w.done.kept?`; <b>${w.done.kept}</b> kept because ${w.done.kept===1?'it has':'they have'} a loan payment record`:''}. You can import your fresh file now with <b>Import</b>.</p></section>`;
    const c=w.counts;if(!c.deleting)return `<section class="crm-panel crm-wipe"><header><h3>Delete all closed loans</h3>${x}Close</button></header><p>There are no closed loans to delete${c.kept?` (${c.kept} ${c.kept===1?'has a payment record and stays':'have payment records and stay'})`:''}.</p></section>`;
    return `<section class="crm-panel crm-wipe"><header><h3>Delete all closed loans?</h3>${x}Cancel</button></header>
      <ul><li><b>${c.deleting}</b> closed loan${c.deleting===1?'':'s'} will be <b>permanently deleted</b>. This cannot be undone.</li>
      ${c.kept?`<li><b>${c.kept}</b> closed loan${c.kept===1?'':'s'} with a loan payment record ${c.kept===1?'stays':'stay'}. To remove ${c.kept===1?'it':'them'} too, delete the payment${c.kept===1?'':'s'} in Loan payments first.</li>`:''}
      <li>Leads, their notes, closed homes and payments are not changed.</li></ul>
      <p class="adm-muted">Tip: click <b>Export CSV</b> first to keep a copy.</p>
      <form id="clWipeForm" class="crm-wipe-form" novalidate><label><span>Type <b>DELETE</b> to confirm</span><input name="confirm" autocomplete="off" spellcheck="false" placeholder="DELETE"></label><button class="studio-btn danger" type="submit">Delete ${c.deleting} closed loan${c.deleting===1?'':'s'}</button><p class="auth-error" role="alert" hidden></p></form></section>`;}
  async function clWipeSubmit(f){const err=$('.auth-error',f),v=f.elements.confirm.value.trim();if(v!=='DELETE'){err.hidden=false;err.textContent='Type DELETE in capital letters to confirm.';f.elements.confirm.focus();return;}
    const btn=$('button[type=submit]',f);btn.disabled=true;btn.textContent='Deleting…';const res=await MockAPI.deleteAllClosedLoans('DELETE');
    if(!res||!res.ok){btn.disabled=false;btn.textContent='Try again';err.hidden=false;err.textContent=res&&res.error||'Could not delete the closed loans.';return;}
    A.clWipe={done:res};feedback(`${res.deleted} closed loan${res.deleted===1?'':'s'} deleted.`);paint();}
  /* One co-borrower row on the closed loan form: a contact (searchable) and how they relate to the main borrower. */
  const CL_RELS=['Spouse','Partner','Family','Friend','Business partner','Other'];
  function clCobRow(x){x=x||{};const ls=chLeads();return `<div class="cl-cob-row"><div class="cl-cob-pick"><select class="cob-lead" aria-label="Co-borrower contact"><option value="">Pick a contact</option>${ls.map(l=>`<option value="${esc(l.id)}" ${l.id===x.leadId?'selected':''}>${esc([l.lastName,l.firstName].filter(Boolean).join(', ')||l.name||l.email)}${l.email?' · '+esc(l.email):''} · ${esc(l.id)}${l.archived?' (archived)':''}</option>`).join('')}</select></div>
    <label class="cl-cob-rel">Relationship<select class="cob-rel">${CL_RELS.map(r=>`<option ${r===(x.relationship||'Spouse')?'selected':''}>${r}</option>`).join('')}</select></label><button type="button" class="adm-link danger cl-cob-del" data-action="cl-cob-del" title="Remove this co-borrower from the loan">Remove</button></div>`;}
  function clForm(){const e=A.loanEdit;if(!e)return '';const cur=e!=='new'?MockAPI.getClosedLoans().find(c=>c.id===e):null,pre=A.loanPrefill||{},src=cur||pre,v=k=>esc(src[k]??'');
    const leadId=src.leadId||'',lead=leadId?(MockAPI.getLeads()||[]).find(l=>l.id===leadId):null;
    const opt=(list,sel)=>`<option value="">—</option>`+list.map(x=>`<option ${x===sel?'selected':''}>${esc(x)}</option>`).join('');
    const uniq=k=>[...new Set(MockAPI.getClosedLoans().map(c=>c[k]).filter(Boolean))].sort();
    const dl=(id,list)=>`<datalist id="${id}">${list.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>`;
    const inp=(k,label,attrs='')=>`<label>${label}<input name="${k}" value="${v(k)}" ${attrs}></label>`;
    const money=(k,label,req)=>inp(k,label,`type="number" min="0" step="1" inputmode="numeric" ${req?'required':''}`);
    const sel=(k,label,list)=>`<label>${label}<select name="${k}"${k==='loanType'||k==='structure'?' required':''}>${opt(list,src[k]||'')}</select></label>`;
    // A dropdown from Admin → Dropdowns; the value this loan already has stays a choice.
    const dsel=(k,label,key)=>{const cur=src[k]==null?'':String(src[k]);return `<label>${label}<select name="${k}"${k==='loanType'||k==='structure'?' required':''}>${opt(MockAPI.dd(key,cur),cur)}</select></label>`;};
    const sec=t=>`<h4 class="cl-sec">${t}</h4>`;
    return `<form class="crm-panel ch-form" id="admLoanForm"><header><h3>${cur?`Edit closed loan <span class="rec-id-tag">${esc(cur.id)}</span>`:'Add a closed loan'}</h3><button type="button" class="adm-link" data-action="cl-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      ${sec('Borrower')}<label class="wide">Contact<select name="leadId"><option value="">New contact from the first and last name below</option>${chLeads().map(l=>`<option value="${esc(l.id)}" ${l.id===leadId?'selected':''}>${esc([l.lastName,l.firstName].filter(Boolean).join(', ')||l.name||l.email)}${l.email?' · '+esc(l.email):''} · ${esc(l.id)}${l.archived?' (archived)':''}</option>`).join('')}</select><small class="adm-muted">First and last name come from the contact. Pick an existing contact, or type a name to create a new contact.</small></label>
      <label>First Name<input name="firstName" maxlength="60" value="${esc(lead?lead.firstName:(pre.firstName||''))}" ${lead?'disabled':''}></label><label>Last Name<input name="lastName" maxlength="80" value="${esc(lead?lead.lastName:(pre.lastName||''))}" ${lead?'disabled':''}></label>
      ${sec('Co-borrowers')}<div class="wide cl-cob" id="clCob">${(src.coBorrowers||[]).map(clCobRow).join('')}<button type="button" class="adm-mini ghost cl-cob-add" data-action="cl-cob-add">+ Add co-borrower</button><small class="adm-muted">Other people on this loan, such as a spouse, partner, family member or friend. Each must be a contact. The loan then shows on their contact too, and they count as a Client. A co-borrower marked Spouse is also linked as the borrower’s spouse in Contacts.</small></div>
      ${sec('Loan file')}${inp('internalLoanNo','Internal Loan Number','maxlength="40"')}${inp('externalLoanNo','External Loan Number (Lender)','maxlength="40"')}${dsel('loanOfficer','Loan Officer','loan.loanOfficer')}${dsel('company','Company','loan.company')}${dsel('lender','Lender','loan.lender')}
      ${sec('Realtor')}${inp('realtor','Realtor','maxlength="120" list="clRealtors"')}${inp('realtorPhone','Realtor Phone','type="tel" maxlength="20" placeholder="(702) 555-0100"')}${inp('realtorEmail','Realtor Email','type="email" maxlength="160"')}
      ${sec('Property')}<label class="wide">Property Address<input name="address" required maxlength="200" value="${v('address')}" placeholder="Street address"></label>${inp('city','City','maxlength="80" list="clCities"')}${inp('county','County','maxlength="80" list="clCounties"')}${dsel('state','State','loan.state')}${inp('zip','Zip Code','maxlength="10" inputmode="numeric" placeholder="89138" required pattern="\\d{5}(-\\d{4})?"')}${dsel('occupancy','Occupancy Type','loan.occupancy')}${dsel('structure','House Structure','loan.structure')}${dsel('newConstruction','New Construction','loan.newConstruction')}${inp('builderName','Builder Name','maxlength="120" list="clBuilders"')}
      ${sec('Loan')}${dsel('loanType','Loan Type','loan.loanType')}${dsel('loanPurpose','Loan Purpose','loan.loanPurpose')}${inp('interestRate','Interest Rate (%)','type="number" min="0" max="20" step="0.001" inputmode="decimal" placeholder="6.125"')}<label>Loan Term<select name="loanTerm">${(()=>{const cur=src.loanTerm==null||src.loanTerm===''?'':String(src.loanTerm);return `<option value="">—</option>`+MockAPI.dd('loan.loanTerm',cur).map(t=>`<option value="${esc(t)}" ${t===cur?'selected':''}>${esc(t)} Yr</option>`).join('');})()}</select></label>${dsel('rateType','Fixed/ARM','loan.rateType')}${dsel('buydown','Buydown Type','loan.buydown')}<label>1st Int Rate<input id="clRate1" disabled title="Worked out: interest rate minus the buydown for year 1"></label><label>2nd Int Rate<input id="clRate2" disabled title="Worked out: interest rate minus the buydown for year 2"></label><label>3rd Int Rate<input id="clRate3" disabled title="Worked out: interest rate minus the buydown for year 3"></label><label>4th Int Rate<input id="clRate4" disabled title="Worked out: interest rate minus the buydown for year 4 (the note rate unless the buydown has 4 steps)"></label>${dsel('channel','NDC/Broker/Loan Factory','loan.channel')}${dsel('compPaid','BPC/LPC Paid','loan.compPaid')}${inp('creditScoreAtClose','Credit Score as of Close Date','type="number" min="300" max="850" step="1" inputmode="numeric" placeholder="300–850"')}${inp('miPayment','MI Payment (monthly)','type="number" min="0" step="0.01" inputmode="decimal"')}
      ${sec('Amounts')}${money('salePrice','Sale Price')}${money('appraisedValue','Appraised Value')}${dsel('appraisalWaiver','Appraisal Waiver','loan.appraisalWaiver')}${money('currentValue','Current Market Value')}${money('downPayment','Down Payment')}${money('loanAmount','Loan Amount',true)}${money('outstandingBalance','Outstanding Loan Amount')}<label>Current LTV (%)<input id="clLtvOut" name="ltv" type="number" min="0" max="150" step="0.01" inputmode="decimal" title="Type an LTV to fill in the loan amount, or type the loan amount to fill in the LTV" value=""></label>
      ${sec('Dates')}${inp('closingDate','Closing/Signing Date','type="date" required min="1990-01-01"')}${inp('fundingDate','Funding Date','type="date" min="1990-01-01"')}
      ${dl('clLos',uniq('loanOfficer'))}${dl('clCos',uniq('company'))}${dl('clLenders',[...new Set([...uniq('lender'),...MockAPI.getClosed().map(c=>c.lender).filter(Boolean)])].sort())}${dl('clRealtors',uniq('realtor'))}${dl('clBuilders',uniq('builderName'))}${dl('clCities',[...new Set([...uniq('city'),'Las Vegas','Henderson','North Las Vegas','Boulder City','Mesquite','Pahrump'])].sort())}${dl('clCounties',[...new Set([...uniq('county'),'Clark','Nye'])].sort())}
      </div><p class="adm-muted ch-note">Current LTV and Loan Amount fill each other in: type either one. The 1st, 2nd and 3rd year interest rates are worked out from the interest rate and the buydown. For a purchase, a blank down payment is filled in as sale price minus loan amount. Saving moves the contact’s stage to Closed.</p><div class="crm-form-foot"><button class="adm-mini">${cur?'Save changes':'Add closed loan'}</button></div></form>`;}
  function admLoans(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Closed loans are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const all=MockAPI.getClosedLoans(),years=[...new Set(all.map(c=>c.year).filter(Boolean))].sort((a,b)=>b-a),los=[...new Set(all.map(c=>c.loanOfficer).filter(Boolean))].sort();
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}"><option value="">${label}</option>${list.map(x=>`<option ${String(A[name])===String(x)?'selected':''}>${esc(x)}</option>`).join('')}${BLANK_OPT(A[name])}</select>`;
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="admLoanFilters" onsubmit="return false"><label class="adm-search"><input name="clQ" value="${esc(A.clQ)}" placeholder="Search name, loan number, address, lender, officer, realtor…" aria-label="Search closed loans"></label>${sel('clYear','Any year',years)}${sel('clType','Any loan type',MockAPI.LOAN_TYPES)}${sel('clPurpose','Any purpose',MockAPI.LOAN_PURPOSES)}${los.length?sel('clLo','Any officer',los):''}<div class="adm-range cl-view" role="group" aria-label="Closed loans view">${[['list','List'],['insights','Insights']].map(([v,l])=>`<button type="button" data-action="cl-view" data-view="${v}" class="${(A.clView||'list')===v?'on':''}" aria-pressed="${(A.clView||'list')===v}">${l}</button>`).join('')}</div></form>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="cl-edit" data-id="new">+ Add closed loan</button>${imButton('closed_loans')}<button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="closed_loans">Export CSV</button><button type="button" class="adm-link danger crm-wipe-btn" data-action="cl-wipe">Delete all closed loans</button></div></div>
      ${A.clWipe?clWipePanel():''}${imPanel('closed_loans')}${clForm()}<div id="clResults">${clBody()}</div>`;}
  async function clDo(action,t){const id=t.dataset.id;
    if(action==='cl-view'){A.clView=t.dataset.view;paint();return true;}
    if(action==='cl-wipe'){if(A.clWipe){A.clWipe=null;paint();return true;}A.loanEdit=null;A.clWipe={loading:true};paint();const res=await MockAPI.deleteAllClosedLoans();A.clWipe=res&&res.ok?{counts:res}:{error:res&&res.error||'Could not count the closed loans.'};paint();$('#clWipeForm [name=confirm]')?.focus();return true;}
    if(action==='cl-edit'){A.loanEdit=id;if(id!=='new')A.loanPrefill=null;paint();setTimeout(()=>{const f=$('#admLoanForm');if(f){const o=$('#clLtvOut');if(o)o.value=clLtvPreview(f);clRatePreview(f);f.elements.leadId?.focus();f.scrollIntoView({block:'start',behavior:'smooth'});}},0);return true;}
    if(action==='cl-cancel'){A.loanEdit=null;A.loanPrefill=null;paint();return true;}
    if(action==='cl-cob-add'){t.insertAdjacentHTML('beforebegin',clCobRow({}));tblScan();const r=t.previousElementSibling;(r.querySelector('.lead-search')||r.querySelector('select'))?.focus();return true;}
    if(action==='cl-cob-del'){t.closest('.cl-cob-row')?.remove();return true;}
    if(action==='cl-del'){const c=MockAPI.getClosedLoans().find(x=>x.id===id);if(!confirm(`Delete the closed loan${c?.internalLoanNo?' '+c.internalLoanNo:''} at ${c?.address||'this address'}? This cannot be undone. The lead is kept.`))return true;const res=await MockAPI.deleteClosedLoan(id);feedback(res&&res.ok===false?res.error:'Closed loan deleted.');if(A.loanEdit===id)A.loanEdit=null;paint();return true;}
    if(action==='cl-add-for-lead'){Object.assign(A,{tab:'loans',loanEdit:'new',loanPrefill:{leadId:id},clQ:'',clYear:'',clType:'',clPurpose:'',clLo:''});paint();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    return false;}
  async function clSubmit(f){const d=Object.fromEntries(new FormData(f));if(A.loanEdit&&A.loanEdit!=='new')d.id=A.loanEdit;
    d.coBorrowers=[...f.querySelectorAll('.cl-cob-row')].map(r=>({leadId:r.querySelector('.cob-lead').value,relationship:r.querySelector('.cob-rel').value})).filter(x=>x.leadId);
    if(d.leadId&&d.coBorrowers.some(x=>x.leadId===d.leadId)){feedback('The main borrower is also listed as a co-borrower. Remove that row.');return;}
    const res=await MockAPI.saveClosedLoan(d);if(res&&res.ok===false){feedback(res.error||'Not saved.');return;}
    A.loanEdit=null;A.loanPrefill=null;feedback((d.leadId?'Closed loan saved.':'Closed loan saved, and a new lead was created for it.')+(res&&res.spouseNote?' '+res.spouseNote:''));paint();}
  function clInput(e){const el=e.target;
    const ff=el.closest('#admLoanFilters');if(ff&&el.name in A){A[el.name]=el.value;const r=$('#clResults');if(r)r.innerHTML=clBody();return true;}
    const f=el.closest('#admLoanForm');if(!f)return false;
    if(el.name==='leadId'&&e.type==='change'){const l=(MockAPI.getLeads()||[]).find(x=>x.id===el.value);['firstName','lastName'].forEach(k=>{const i=f.elements[k];i.disabled=!!l;i.value=l?(l[k]||''):'';});return true;}
    if(el.name==='ltv'){if(e.type==='input'||e.type==='change')clLtvApply(f);return true;}
    if(['salePrice','appraisedValue','currentValue','loanAmount','outstandingBalance'].includes(el.name)){const o=$('#clLtvOut');if(o&&document.activeElement!==o)o.value=clLtvPreview(f);return false;}
    if(el.name==='interestRate'||el.name==='buydown'){clRatePreview(f);return false;}
    return false;}
  /* ======================= Admin → Refi Opportunities, Today's Rates, Lost Clients =======================
     The numbers are worked out on the server (refi.js) and arrive with the state as MockAPI.getRefi():
     { today, settings, rates (current per product), history (every version), rows (one per loan), summary }. */
  const rfData=()=>(MockAPI.getRefi&&MockAPI.getRefi())||null;
  const rfPct=n=>rate3(n);
  const rfMoney=n=>n==null?'—':usd(n);
  const RF_CLASS={Hot:'hot',Warm:'warm',Watch:'watch','Not in range':'none','Rate unknown':'unknown','No rate on sheet':'unknown'};
  const rfBadge=s=>`<span class="rf-st rf-${RF_CLASS[s]||'none'}">${esc(s)}</span>`;
  const RF_LOAN_TYPES=['Conventional','FHA','VA','USDA','Jumbo','Non-QM','DSCR','HELOC','Other'];
  const rfLine=r=>r.noteRate==null?'Rate unknown':r.todayRate==null?`${rfPct(r.noteRate)} · no ${r.productType} ${r.productTerm}-yr rate on the sheet`:`${rfPct(r.noteRate)} → ${rfPct(r.todayRate)}${r.savings!=null?`, saves ~${usd(r.savings)}/mo`:''}${r.breakeven!=null?`, break-even ${r.breakeven} mo`:''}`;
  /* Best row per contact (not hidden), for the contact badge, the Contacts filter and the contact screen. */
  let rfLeadCache=[null,null];
  function rfByLead(){const d=rfData(),m=new Map(),ord=['Hot','Warm','Watch'];if(!d)return m;if(rfLeadCache[0]===d)return rfLeadCache[1];rfLeadCache=[d,m];
    for(const r of d.rows){if(r.hidden||r.dnc||!ord.includes(r.status))continue;const c=m.get(r.leadId);if(!c||ord.indexOf(r.status)<ord.indexOf(c.status)||(r.status===c.status&&(r.savings||0)>(c.savings||0)))m.set(r.leadId,r);}return m;}
  const rfInRange=l=>{const r=rfByLead().get(l.id);return !!r&&(r.status==='Hot'||r.status==='Warm');};
  function rfLeadBadge(l,long){const r=rfByLead().get(l&&l.id);if(!r||!(r.status==='Hot'||r.status==='Warm'))return '';
    return ` <button type="button" class="crm-reg rf-reg rf-${RF_CLASS[r.status]}" data-action="rf-goto" data-id="${esc(r.refId)}" title="${esc(rfLine(r))} (${esc(r.source)} ${esc(r.refId)})">Refi: ${esc(r.status)}${long&&r.savings!=null?` · ~${usd(r.savings)}/mo`:''}</button>`;}
  function rfNewBanner(){const n=A.rfNew;if(!n||!n.ids.length)return '';const left=n.ids.filter(id=>{const r=(rfData()?.rows||[]).find(x=>x.refId===id);return r&&!r.openTaskId&&!r.dnc;});
    return `<section class="crm-panel rf-banner"><p><b>${n.ids.length} client${n.ids.length===1?'':'s'} just became Hot</b> with the rate you saved.${left.length?` ${left.length} ${left.length===1?'has':'have'} no refi task yet.`:' Each already has a refi task.'}</p><div>${left.length?`<button type="button" class="adm-mini" data-action="rf-tasks" data-ids="${esc(left.join(','))}">Create ${left.length} Priority 1 task${left.length===1?'':'s'}</button>`:''}${A.tab!=='refi'?`<button type="button" class="adm-mini ghost" data-action="rf-open-list" data-st="Hot">See them</button>`:''}<button type="button" class="adm-link" data-action="rf-dismiss">Dismiss</button></div></section>`;}
  const RF_FILTERS=[['active','In range'],['Hot','Hot'],['Warm','Warm'],['Watch','Watch'],['stepup','Buydown step-up soon'],['flags','Has a flag'],['Rate unknown','Rate unknown'],['No rate on sheet','No rate on sheet'],['Not in range','Not in range'],['hidden','Hidden (contacted, not interested, refinanced)'],['all','Everything']];
  function rfFiltered(){const d=rfData();if(!d)return [];const q=String(A.rfQ||'').toLowerCase().trim(),st=A.rfSt||'active',lim=d.settings.stepUpDays;
    return d.rows.filter(r=>{if(A.rfSrc&&r.source!==A.rfSrc)return false;if(q&&![r.name,r.refId,r.leadId,r.address,r.email,r.lender,r.productType].join(' ').toLowerCase().includes(q))return false;
      if(st==='all')return true;if(st==='hidden')return !!r.hidden;if(r.hidden)return false;
      if(st==='active')return ['Hot','Warm','Watch'].includes(r.status)||(r.stepUp&&r.stepUp.days<=lim);
      if(st==='stepup')return !!(r.stepUp&&r.stepUp.days<=lim);if(st==='flags')return r.flags.some(f=>f.kind!=='dnc');return r.status===st;});}
  function rfActions(r){if(r.leadMissing)return '<span class="adm-muted">Contact removed</span>';
    if(r.hidden)return `<button type="button" class="adm-link" data-action="rf-track" data-id="${esc(r.refId)}" data-st="">Show again</button>`;
    const task=r.openTaskId?`<button type="button" class="adm-mini ghost" data-action="rf-open-task" data-id="${esc(r.openTaskId)}" title="A refi task is open for this loan">Task open</button>`:r.dnc?'':`<button type="button" class="adm-mini" data-action="rf-task" data-id="${esc(r.refId)}" title="Priority 1 task, due today, with these numbers in a running note">Create task</button>`;
    return `${task}<select class="rf-mark" data-rf-track="${esc(r.refId)}" aria-label="Mark ${esc(r.name)}" title="Contacted hides it for ${rfData().settings.contactedHideDays} days; Not interested hides it until the rate drops another ${rfData().settings.notInterestedDrop}%"><option value="">Mark as…</option>${['Contacted','Not interested','Refinanced elsewhere'].map(x=>`<option>${x}</option>`).join('')}</select>`;}
  function rfFlags(r){return r.flags.map(f=>`<span class="rf-flag rf-f-${f.kind}" title="${esc(f.text)}">${esc(f.kind==='stepup'?'Step-up '+(r.stepUp?chDate(r.stepUp.date):''):f.kind==='season'?'Seasoning':f.kind==='mi'?'Drop MI':f.kind==='dnc'?'Do not contact':f.text)}</span>`).join('')+(r.inBuydown?`<span class="rf-flag rf-f-bd" title="Paying ${rfPct(r.currentRate)} this year under the buydown; the note rate is ${rfPct(r.noteRate)}">In buydown</span>`:'');}
  function rfRows(){const d=rfData(),ls=rfFiltered(),src=r=>r.source==='Closed loan'?'lp-open-loan':r.source==='Lost client'?'ls-edit':'rf-open-home';
    return `<div class="adm-table-wrap"><table data-total="${d.rows.length}" class="adm-table rf-table"><thead><tr><th>Status</th><th>Client</th><th>Source</th><th>Loan</th><th>Their rate</th><th>Today’s rate</th><th>Balance</th><th>Savings / mo</th><th>Break-even</th><th>Flags</th><th></th></tr></thead><tbody>
      ${ls.map(r=>`<tr class="${r.dnc?'rf-dnc':''}${r.hidden?' rf-hid':''}"><td data-sort="${['Hot','Warm','Watch','Not in range','Rate unknown','No rate on sheet'].indexOf(r.status)}">${rfBadge(r.status)}${r.hidden?`<small class="adm-muted rf-why">${esc(r.hidden)}</small>`:''}</td>
        <td data-sort="${esc(String(r.name).toLowerCase())}">${r.leadMissing?'<span class="adm-muted">Contact removed</span>':`<button type="button" class="tk-lead ch-name" data-action="crm-open-task-lead" data-id="${esc(r.leadId)}" title="Open contact ${esc(r.leadId)}">${esc(r.name)}</button>`}${r.phone?`<small class="adm-muted ch-id">${esc(r.phone)}</small>`:''}</td>
        <td data-sort="${esc(r.refId)}"><button type="button" class="adm-link rec-id" data-action="${src(r)}" data-id="${esc(r.refId)}" title="Open ${esc(r.source.toLowerCase())} ${esc(r.refId)}">${esc(r.refId)}</button><small class="adm-muted ch-id">${esc(r.source)}${r.lender&&r.source==='Lost client'?' · '+esc(r.lender):''}</small></td>
        <td>${esc(r.productType)} ${esc(String(r.productTerm))}-yr${r.rateType==='ARM'?' ARM':''}${r.estimatedLoan?'<small class="adm-muted ch-id">estimated loan</small>':''}</td>
        <td data-sort="${r.noteRate??''}" class="cl-num">${rfPct(r.noteRate)}${r.inBuydown?`<small class="adm-muted ch-id">now ${rfPct(r.currentRate)}</small>`:''}</td>
        <td data-sort="${r.todayRate??''}" class="cl-num">${rfPct(r.todayRate)}${r.rateDrop!=null?`<small class="ch-id ${r.rateDrop>0?'rf-good':'adm-muted'}" title="Rate drop: their note rate minus today’s rate">${r.rateDrop>0?'↓ '+rfPct(r.rateDrop):r.rateDrop<0?'↑ '+rfPct(-r.rateDrop):'same'}</small>`:''}${r.todayProduct&&r.todayProduct!==`${r.productType} ${r.productTerm}`?`<small class="adm-muted ch-id">${esc(r.todayProduct)}-yr rate</small>`:''}</td>
        <td data-sort="${r.balance??''}" class="cl-num" title="${r.balanceEstimated?'Estimated: amortized from the loan amount since closing':''}">${r.balance==null?'—':(r.balanceEstimated?'~':'')+usd(r.balance)}</td>
        <td data-sort="${r.savings??''}" class="cl-num"><b class="${r.savings>0?'rf-good':''}">${r.savings==null?'—':usd(r.savings)}</b>${r.currentPI!=null?`<small class="adm-muted ch-id cl-nowrap" title="Principal and interest now → after refinancing">P&amp;I ${usd(r.currentPI)} → ${usd(r.newPI)}</small>`:''}</td>
        <td data-sort="${r.breakeven??''}" class="cl-num">${r.breakeven==null?'—':r.breakeven+' mo'}${r.closingCost!=null?`<small class="adm-muted ch-id cl-nowrap" title="Estimated closing costs, including the rate’s points">costs ${usd(r.closingCost)}</small>`:''}</td>
        <td class="rf-flags">${rfFlags(r)}</td><td class="adm-edit-col rf-act-col">${rfActions(r)}</td></tr>`).join('')||`<tr><td colspan="11" class="adm-empty">${d.rows.length?'No loans match these filters.':'No loans yet. Closed Loans, Lost Clients and Closed Homes bought with a loan show here.'}</td></tr>`}
      </tbody></table></div>`;}
  function admRefi(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Refi Opportunities needs the database. Start the site with the local server and sign in as an admin.</p>`;
    const d=rfData();if(!d)return `<p class="crm-empty big">Refi numbers are not available. Reload the page.</p>`;const s=d.summary,st=d.settings;
    const hotFree=d.rows.filter(r=>r.status==='Hot'&&!r.hidden&&!r.dnc&&!r.openTaskId&&!r.leadMissing);
    const kpi=(label,val,note,f)=>`<button type="button" class="crm-kpi ${A.rfSt===f?'on':''}" data-action="rf-filter" data-st="${f}"><span>${label}</span><b>${val}</b><small>${note}</small></button>`;
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}">${list.map(([v,l])=>`<option value="${esc(v)}" ${String(A[name]||'')===String(v)?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
    return `${!d.rates.length?`<section class="crm-panel rf-banner"><p><b>No rates on Today’s Rates yet.</b> Add today’s rate for each product to see who could save.</p><div><button type="button" class="adm-mini" data-action="adm-tab" data-tab="rates">Add today’s rates</button></div></section>`:''}${rfNewBanner()}
      <div class="crm-kpis rf-kpis">${kpi('Hot',s.hot,`drop ≥ ${st.hotDrop}% or ≥ ${usd(st.hotSavings)}/mo`,'Hot')}${kpi('Warm',s.warm,`drop ≥ ${st.warmDrop}% or ≥ ${usd(st.warmSavings)}/mo`,'Warm')}${kpi('Watch',s.watch,`drop ≥ ${st.watchDrop}%`,'Watch')}${kpi('Buydown step-ups',s.stepUps,`in the next ${st.stepUpDays} days`,'stepup')}${kpi('Hidden',s.hidden,'contacted, not interested, refinanced','hidden')}</div>
      <div class="crm-top"><form class="adm-filters crm-filters" id="admRefiFilters" onsubmit="return false"><label class="adm-search"><input name="rfQ" value="${esc(A.rfQ||'')}" placeholder="Search name, record ID, address, lender…" aria-label="Search refi opportunities"></label>${sel('rfSt','Show',RF_FILTERS)}${sel('rfSrc','Source',[['','Every source'],['Closed loan','Closed loans'],['Lost client','Lost clients'],['Closed home','Closed homes']])}</form>
      <div class="crm-top-actions">${hotFree.length?`<button type="button" class="adm-mini" data-action="rf-tasks" data-ids="${esc(hotFree.map(r=>r.refId).join(','))}">Create tasks for ${hotFree.length} Hot</button>`:''}<button type="button" class="adm-mini ghost" data-action="adm-tab" data-tab="rates">Today’s Rates</button><button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="refi_opportunities">Export CSV</button></div></div>
      <div id="rfResults">${rfRows()}</div>
      <p class="adm-muted ch-note">Savings compare their principal and interest at the note rate with a new loan for today’s balance at today’s rate for the same loan type and term (the rate sheet’s term). Closing costs: ${st.closingCostMode==='flat'?usd(st.closingCostFlat):st.closingCostPct+'% of the balance'} plus the rate’s points. Balances marked ~ are estimated from the loan amount and closing date${d.rows.some(r=>r.source==='Closed home')?`; Closed Homes use the sale price less ${st.homeDownPct}% down unless an estimated balance is typed on the home`:''}. These are planning estimates, not underwriting: confirm eligibility and seasoning on each loan.</p>`;}
  async function rfDo(action,t){const id=t.dataset.id;
    if(action==='rf-filter'){A.rfSt=A.rfSt===t.dataset.st?'active':t.dataset.st;paint();return true;}
    if(action==='rf-open-list'){Object.assign(A,{tab:'refi',rfSt:t.dataset.st||'active',rfQ:'',rfSrc:''});paint();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    if(action==='rf-goto'){Object.assign(A,{tab:'refi',rfSt:'all',rfQ:id,rfSrc:''});C.lead=null;paint();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    if(action==='rf-dismiss'){A.rfNew=null;paint();return true;}
    if(action==='rf-open-home'){Object.assign(A,{tab:'closed',chView:'list',chQ:id,chYear:'',chFin:'',closedEdit:id,closedPrefill:null});C.lead=null;paint();root.scrollTo({top:0,behavior:'instant'});admTop();setTimeout(()=>$('#admClosedForm')?.scrollIntoView({block:'start'}),0);return true;}
    if(action==='rf-open-task'){Object.assign(A,{tab:'tasks',taskSt:'open',taskQ:'',taskPri:'',taskOwner:'',taskCat:'',taskLead:'',taskDue:'',taskEdit:id,taskCopy:null,edit:null});paint();root.scrollTo({top:0,behavior:'instant'});admTop();setTimeout(()=>{const f=$('#admTaskForm');if(f){taskFormFit();f.scrollIntoView({block:'nearest',behavior:'smooth'});}},0);return true;}
    if(action==='rf-task'||action==='rf-tasks'){const ids=action==='rf-task'?[id]:String(t.dataset.ids||'').split(',').filter(Boolean);if(!ids.length)return true;
      if(ids.length>1&&!confirm(`Create ${ids.length} Priority 1 tasks, due today, one for each client?`))return true;
      t.disabled=true;const res=await MockAPI.refiTasks(ids);if(!res||res.ok===false){t.disabled=false;feedback(res&&res.error||'Tasks were not created.');return true;}
      if(A.rfNew)A.rfNew.ids=A.rfNew.ids.filter(x=>!res.made.some(m=>m.refId===x));
      paint();feedback(`${res.made.length} refi task${res.made.length===1?'':'s'} created${res.skipped.length?`; ${res.skipped.length} skipped (${[...new Set(res.skipped.map(x=>x.why))].join(', ')})`:''}. They show in Priority 1 due today.`);return true;}
    if(action==='rf-track'){await rfTrack(id,t.dataset.st||'');return true;}
    return false;}
  async function rfTrack(id,st){const r=(rfData()?.rows||[]).find(x=>x.refId===id);let note='';
      if(st==='Not interested'||st==='Refinanced elsewhere')note=prompt(`${st}: ${r?r.name:''}. Add a note (optional).`,'');
      if(note===null){paint();return;}
      const res=await MockAPI.refiTrack(id,st,note);paint();feedback(res&&res.ok===false?res.error:st==='Contacted'?`Marked contacted. Hidden for ${rfData().settings.contactedHideDays} days.`:st==='Not interested'?'Marked not interested. It comes back if the rate drops further.':st?'Marked refinanced elsewhere.':'Back on the list.');}
  /* ---------- Today's Rates (rate sheet, history, settings) ---------- */
  function rtForm(){const e=A.rtEdit;if(!e)return '';const d=rfData(),cur=e!=='new'?d.rates.find(r=>`${r.loanType} ${r.term}`===e):null,[pt,pn]=e!=='new'?e.split(' '):['',''];
    const v=(k,def='')=>esc(cur&&cur[k]!=null?cur[k]:def);
    return `<form class="crm-panel ch-form" id="admRateForm"><header><h3>${e==='new'?'Add a product':`Today’s rate: ${esc(pt)} ${esc(pn)}-yr`}</h3><button type="button" class="adm-link" data-action="rt-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      <label>Loan Type<select name="loanType" required ${e!=='new'?'disabled':''}>${RF_LOAN_TYPES.map(x=>`<option ${x===(pt||'Conventional')?'selected':''}>${x}</option>`).join('')}</select></label>${e!=='new'?`<input type="hidden" name="loanType" value="${esc(pt)}">`:''}
      <label>Term (years)<input name="term" type="number" min="1" max="50" step="1" required value="${esc(pn||'30')}" ${e!=='new'?'readonly':''}></label>
      <label>Today’s Rate (%)<input name="noteRate" type="number" min="0.001" max="20" step="0.001" inputmode="decimal" required value="${v('noteRate')}" placeholder="6.25"></label>
      <label>Points / cost (%)<input name="points" type="number" min="-10" max="10" step="0.001" inputmode="decimal" value="${v('points')}" placeholder="0.5" title="Discount points as a % of the loan. A negative number is a lender credit."></label>
      <label>Buydown<input name="buydown" list="rtBuydowns" maxlength="30" value="${v('buydown')}" placeholder="None, 2-1, 3-2-1, 1-1-1"></label><datalist id="rtBuydowns">${['None','1-0','2-1','3-2-1','1-1-1','4-3-2-1'].map(x=>`<option value="${x}">`).join('')}</datalist>
      ${[1,2,3,4].map(i=>`<label>Year ${i} Rate<input name="year${i}" id="rtY${i}" type="number" min="0" max="20" step="0.001" inputmode="decimal" value="${esc(cur&&cur['year'+i]!=null?cur['year'+i]:'')}" placeholder="${esc(cur?String(cur.years[i-1]??''):'')}" title="Blank = worked out from the rate and the buydown. Type a rate to override (e.g. a lender-specific buydown)."></label>`).join('')}
      <label>Effective Date<input name="effectiveDate" type="date" required value="${esc(d.today)}"></label>
      <label class="wide">Note<input name="note" maxlength="300" placeholder="Lender, lock period, assumptions…"></label>
      </div><p class="adm-muted ch-note">Saving adds a new version, so the history keeps how rates moved. Year 1–4 rates fill in from the buydown (2-1 takes 2 points off year 1 and 1 off year 2); type a year to override it. Savings use today’s rate (the note rate).</p><div class="crm-form-foot"><button class="adm-mini">Save rate</button></div></form>`;}
  function rtSettings(){const s=rfData().settings,n=(k,label,attrs='',suf='')=>`<label>${label}<span class="rt-in"><input name="${k}" type="number" value="${esc(s[k])}" ${attrs}>${suf?`<em>${suf}</em>`:''}</span></label>`;
    return `<form class="crm-panel ch-form" id="admRefiSettings"><header><h3>Refi settings</h3><button type="button" class="adm-link" data-action="rt-settings-reset">Reset to defaults</button></header><div class="crm-grid ch-grid">
      <h4 class="cl-sec">Closing costs (for break-even)</h4><label>Closing cost<select name="closingCostMode"><option value="pct" ${s.closingCostMode!=='flat'?'selected':''}>% of the balance</option><option value="flat" ${s.closingCostMode==='flat'?'selected':''}>Flat dollar amount</option></select></label>${n('closingCostPct','Percent','min="0" max="10" step="0.05"','%')}${n('closingCostFlat','Flat amount','min="0" max="100000" step="100"','$')}
      <h4 class="cl-sec">Hot</h4>${n('hotDrop','Rate drop at least','min="0" max="5" step="0.125"','%')}${n('hotSavings','or savings at least','min="0" max="10000" step="10"','$/mo')}${n('hotBreakeven','and break-even within','min="1" max="240" step="1"','months')}
      <h4 class="cl-sec">Warm</h4>${n('warmDrop','Rate drop at least','min="0" max="5" step="0.125"','%')}${n('warmSavings','or savings at least','min="0" max="10000" step="10"','$/mo')}${n('warmBreakeven','and break-even within','min="1" max="240" step="1"','months')}
      <h4 class="cl-sec">Watch and follow-up</h4>${n('watchDrop','Watch: rate drop at least','min="0" max="5" step="0.125"','%')}${n('stepUpDays','Flag buydown step-ups','min="1" max="365" step="1"','days ahead')}${n('contactedHideDays','“Contacted” hides a client for','min="1" max="730" step="1"','days')}${n('notInterestedDrop','“Not interested” returns after a further drop of','min="0" max="5" step="0.125"','%')}
      <h4 class="cl-sec">Seasoning reminders (not a decision)</h4>${n('streamlineDays','FHA / VA / USDA streamline','min="0" max="730" step="1"','days')}${n('rateTermMonths','Other rate/term refinance','min="0" max="60" step="1"','months')}${n('cashOutMonths','Cash-out refinance','min="0" max="60" step="1"','months')}
      <h4 class="cl-sec">Closed Homes estimates</h4>${n('homeDownPct','Down payment when no balance is typed','min="0" max="100" step="0.5"','%')}
      </div><p class="adm-muted ch-note">A client is Hot when the rate drop or the monthly savings reaches the Hot level and the break-even is within the Hot months; Warm works the same way; Watch only needs the rate drop. Shared by all admins.</p><div class="crm-form-foot"><button class="adm-mini">Save settings</button></div></form>`;}
  function admRates(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Today’s Rates is saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const d=rfData();if(!d)return `<p class="crm-empty big">Rates are not available. Reload the page.</p>`;
    const cur=new Map(d.rates.map(r=>[`${r.loanType} ${r.term}`,r])),prods=d.settings.products.map(([t,n])=>`${t} ${n}`);
    const prodsAll=[...prods,...[...cur.keys()].filter(k=>!prods.includes(k))];
    const hist=d.history.filter(r=>!A.rtHist||`${r.loanType} ${r.term}`===A.rtHist);
    const count=k=>d.rows.filter(r=>r.todayProduct===k&&!r.hidden&&(r.status==='Hot'||r.status==='Warm')).length;
    return `${rfNewBanner()}<div class="crm-top"><div><p class="adm-muted rt-lead">Update these by hand for now; a rate feed can fill the same sheet later. Refi Opportunities compares each client with the rate for their loan type and term.</p></div><div class="crm-top-actions"><button type="button" class="adm-btn" data-action="rt-edit" data-id="new">+ Add product</button><button type="button" class="adm-mini ghost" data-action="rf-open-list" data-st="active">Refi Opportunities</button><button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="refi_rates">Export history</button></div></div>
      ${rtForm()}
      <section class="crm-panel"><header><h3>Today’s rates</h3><span class="adm-muted">as of ${esc(chDate(d.today))}</span></header><div class="adm-table-wrap"><table class="adm-table rt-table"><thead><tr><th>Product</th><th>Rate</th><th>Points</th><th>Buydown</th><th>Year 1</th><th>Year 2</th><th>Year 3</th><th>Year 4</th><th>Effective</th><th>Hot + Warm</th><th></th></tr></thead><tbody>
      ${prodsAll.map(k=>{const r=cur.get(k);return `<tr><td><b>${esc(k)}-yr</b>${prods.includes(k)?'':'<small class="adm-muted ch-id">not on the sheet</small>'}</td>${r?`<td class="cl-num"><b>${rfPct(r.noteRate)}</b></td><td class="cl-num">${r.points!=null?((+Number(r.points).toFixed(3))+'%'):'—'}</td><td>${esc(r.buydown||'None')}</td>${r.years.map((y,i)=>`<td class="cl-num${r['year'+(i+1)]!=null?' rt-over':''}" title="${r['year'+(i+1)]!=null?'Typed (override)':'Worked out from the buydown'}">${rfPct(y)}</td>`).join('')}<td class="cl-nowrap">${esc(chDate(r.effectiveDate))}${r.createdBy?`<small class="adm-muted ch-id">${esc(r.createdBy)}</small>`:''}</td>`:`<td class="adm-muted cl-nowrap">No rate yet</td>${'<td>—</td>'.repeat(7)}`}
        <td class="cl-num">${r?`<button type="button" class="adm-link" data-action="rf-open-list" data-st="active">${count(k)}</button>`:'—'}</td><td class="adm-edit-col cl-nowrap"><button type="button" class="adm-mini" data-action="rt-edit" data-id="${esc(k)}">${r?'Update':'Add rate'}</button> ${prods.includes(k)?`<button type="button" class="adm-link danger" data-action="rt-remove" data-id="${esc(k)}" title="Take this product off the sheet (its history is kept)">Remove</button>`:''}</td></tr>`;}).join('')}
      </tbody></table></div></section>
      <section class="crm-panel"><header><h3>Rate history</h3><form id="admRateHist" onsubmit="return false"><select name="rtHist" aria-label="Product"><option value="">Every product</option>${[...new Set(d.history.map(r=>`${r.loanType} ${r.term}`))].sort().map(k=>`<option value="${esc(k)}" ${A.rtHist===k?'selected':''}>${esc(k)}-yr</option>`).join('')}</select></form></header>
      ${hist.length?`<div class="adm-table-wrap"><table class="adm-table rt-hist"><thead><tr><th>Effective</th><th>Product</th><th>Rate</th><th>Points</th><th>Buydown</th><th>Years 1–4</th><th>Note</th><th>Saved</th><th></th></tr></thead><tbody>
      ${hist.slice(0,200).map(r=>`<tr><td data-sort="${esc(r.effectiveDate)}" class="cl-nowrap">${esc(chDate(r.effectiveDate))}${r.effectiveDate>d.today?' <small class="adm-muted">(future)</small>':''}</td><td>${esc(r.loanType)} ${r.term}-yr</td><td class="cl-num">${rfPct(r.noteRate)}</td><td class="cl-num">${r.points!=null?((+Number(r.points).toFixed(3))+'%'):'—'}</td><td>${esc(r.buydown||'None')}</td><td class="cl-nowrap">${r.years.map(rfPct).join(' / ')}</td><td>${esc(r.note||'')}</td><td class="cl-nowrap">${esc(r.createdBy||'')}<small class="adm-muted ch-id">${esc(new Date(r.createdAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}</small></td><td><button type="button" class="adm-link danger" data-action="rt-del" data-id="${esc(r.id)}">Delete</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="crm-empty">No rates saved yet.</p>'}</section>
      ${rtSettings()}`;}
  async function rtDo(action,t){const id=t.dataset.id;
    if(action==='rt-edit'){A.rtEdit=id;paint();setTimeout(()=>{const f=$('#admRateForm');if(f){rtPreview(f);f.scrollIntoView({block:'start',behavior:'smooth'});f.elements.noteRate.focus();}},0);return true;}
    if(action==='rt-cancel'){A.rtEdit=null;paint();return true;}
    if(action==='rt-del'){const r=rfData().history.find(x=>x.id===id);if(!r||!confirm(`Delete the ${r.loanType} ${r.term}-yr rate of ${rfPct(r.noteRate)} effective ${chDate(r.effectiveDate)}? Use this to fix a typo; the next most recent version becomes current.`))return true;const res=await MockAPI.deleteRefiRate(id);paint();feedback(res&&res.ok===false?res.error:'Rate deleted.');return true;}
    if(action==='rt-remove'){if(!confirm(`Take ${id}-yr off Today’s Rates? Its history is kept, and saving a rate for it puts it back.`))return true;const prods=rfData().settings.products.filter(([a,b])=>`${a} ${b}`!==id);const res=await MockAPI.saveRefiSettings({products:prods});paint();feedback(res&&res.ok===false?res.error:`${id}-yr removed from the sheet.`);return true;}
    if(action==='rt-settings-reset'){if(!confirm('Put the refi settings back to the defaults (2% closing costs, Hot at 0.75% or $200/mo within 24 months, …)? The products on the sheet are reset too.'))return true;const res=await MockAPI.resetRefiSettings();paint();feedback(res&&res.ok===false?res.error:'Refi settings reset.');return true;}
    return false;}
  function rtPreview(f){const r=clBuydownRates(f.elements.noteRate?.value,/^none$/i.test(f.elements.buydown?.value||'')?'':f.elements.buydown?.value);[1,2,3,4].forEach(i=>{const o=$('#rtY'+i);if(o)o.placeholder=String(r[i-1]||'').replace('%','');});}
  async function rtSubmit(f){const d=Object.fromEntries(new FormData(f));const res=await MockAPI.saveRefiRate(d);
    if(!res||res.ok===false){feedback(res&&res.error||'Not saved.');return;}
    A.rtEdit=null;A.rfNew=res.newHot&&res.newHot.length?{ids:res.newHot}:A.rfNew;paint();
    feedback(res.newHot&&res.newHot.length?`Rate saved. ${res.newHot.length} client${res.newHot.length===1?'':'s'} just became Hot.`:'Rate saved.');}
  async function rsSubmit(f){const d=Object.fromEntries(new FormData(f));const res=await MockAPI.saveRefiSettings(d);paint();feedback(res&&res.ok===false?res.error:'Refi settings saved.');}
  /* ---------- Lost Clients (loans that closed with another lender) ---------- */
  const LS_COLS=[['lender','Lender'],['loanOfficer','Their Loan Officer'],['loanType','Loan Type'],['loanPurpose','Loan Purpose'],['interestRate','Interest Rate','pct'],['buydown','Buydown'],['rate1','1st Int Rate','pct'],['rate2','2nd Int Rate','pct'],['rate3','3rd Int Rate','pct'],['rate4','4th Int Rate','pct'],['loanTerm','Loan Term','term'],['rateType','Fixed/ARM'],['loanAmount','Loan Amount','money'],['outstandingBalance','Outstanding Loan Amount','money'],['salePrice','Sale Price','money'],['currentValue','Current Market Value','money'],['miPayment','MI Payment','cents'],['creditScore','Credit Score','num'],['address','Property Address','wide'],['city','City'],['state','State'],['zip','Zip Code'],['occupancy','Occupancy'],['structure','House Structure'],['realtor','Realtor'],['closingDate','Closing Date','date'],['lostReason','Why We Lost It'],['lostDate','Date We Lost It','date'],['notes','Notes','wide']];
  function lsFiltered(){const q=String(A.lsQ||'').toLowerCase();return MockAPI.getLostLoans().filter(c=>(!q||[c.id,c.firstName,c.lastName,c.leadId,c.lender,c.loanOfficer,c.address,c.city,c.realtor,c.notes].join(' ').toLowerCase().includes(q))&&fMatch(A.lsYear,c.year)&&fMatch(A.lsType,c.loanType)&&fMatch(A.lsReason,c.lostReason));}
  function lsRows(){const ls=lsFiltered(),all=MockAPI.getLostLoans(),vol=ls.reduce((t,c)=>t+(c.loanAmount||0),0),rated=ls.filter(c=>c.interestRate!=null),rows=new Map((rfData()?.rows||[]).map(r=>[r.refId,r]));
    const inRange=ls.filter(c=>{const r=rows.get(c.id);return r&&!r.hidden&&(r.status==='Hot'||r.status==='Warm');}).length;
    const name=(c,k)=>c.leadMissing?`<span class="adm-muted">Contact removed</span>`:`<button type="button" class="tk-lead ch-name" data-action="crm-open-task-lead" data-id="${esc(c.leadId)}" title="Open contact ${esc(c.leadId)}">${esc(c[k]||'—')}</button>`;
    return `<div class="ch-kpis"><div><span>LOST LOANS</span><b>${ls.length}</b>${ls.length<all.length?`<small>of ${all.length}</small>`:''}</div><div><span>LOAN VOLUME</span><b>${usd(vol)}</b></div><div><span>AVERAGE RATE</span><b>${rated.length?rate3(rated.reduce((t,c)=>t+c.interestRate,0)/rated.length):'—'}</b></div><div><span>IN REFI RANGE</span><b>${inRange}</b><small>Hot or Warm</small></div><div><span>RATE UNKNOWN</span><b>${ls.length-rated.length}</b></div></div>
      <div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table cl-table ls-table"><thead><tr><th>ID</th><th>First Name</th><th>Last Name</th><th>Refi</th>${LS_COLS.map(c=>`<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>
      ${ls.map(c=>{const r=rows.get(c.id);return `<tr><td data-sort="${esc(c.id)}" class="cl-nowrap"><button type="button" class="adm-link rec-id" data-action="ls-edit" data-id="${esc(c.id)}" title="Open lost loan ${esc(c.id)}">${esc(c.id)}</button></td><td data-sort="${esc(String(c.firstName||'').toLowerCase())}">${name(c,'firstName')}<small class="adm-muted ch-id">${esc(c.leadId)}</small></td><td data-sort="${esc(String(c.lastName||'').toLowerCase())}">${name(c,'lastName')}</td>
        <td class="cl-nowrap">${r?`<button type="button" class="adm-link rf-cell" data-action="rf-goto" data-id="${esc(c.id)}" title="${esc(rfLine(r))}">${r.hidden?'<span class="rf-st rf-none">Hidden</span>':rfBadge(r.status)}${r.savings>0&&!r.hidden?`<small>~${usd(r.savings)}/mo</small>`:''}</button>`:'—'}</td>${LS_COLS.map(col=>clCell(c,col)).join('')}
        <td class="adm-edit-col cl-nowrap"><button type="button" class="adm-mini" data-action="ls-edit" data-id="${esc(c.id)}">Edit</button> <button type="button" class="adm-link danger" data-action="ls-del" data-id="${esc(c.id)}">Delete</button></td></tr>`;}).join('')||`<tr><td colspan="${LS_COLS.length+5}" class="adm-empty">${all.length?'No lost loans match these filters.':'No lost loans yet. Use + Add lost loan when a client closes with another lender: what you know about their loan lets Refi Opportunities tell you when to reach out.'}</td></tr>`}
      </tbody></table></div>`;}
  function lsForm(){const e=A.lostEdit;if(!e)return '';const cur=e!=='new'?MockAPI.getLostLoans().find(c=>c.id===e):null,pre=A.lostPrefill||{},src=cur||pre,v=k=>esc(src[k]??'');
    const leadId=src.leadId||'',lead=leadId?(MockAPI.getLeads()||[]).find(l=>l.id===leadId):null;
    const opt=(list,sel)=>`<option value="">—</option>`+list.map(x=>`<option ${x===sel?'selected':''}>${esc(x)}</option>`).join('');
    const inp=(k,label,attrs='')=>`<label>${label}<input name="${k}" value="${v(k)}" ${attrs}></label>`;
    const money=(k,label)=>inp(k,label,'type="number" min="0" step="1" inputmode="numeric"');
    const dsel=(k,label,key)=>{const c=src[k]==null?'':String(src[k]);return `<label>${label}<select name="${k}">${opt(MockAPI.dd(key,c),c)}</select></label>`;};
    const sec=t=>`<h4 class="cl-sec">${t}</h4>`;
    const lenders=[...new Set([...MockAPI.dd('lost.lender',''),...MockAPI.getLostLoans().map(c=>c.lender),...MockAPI.getClosedLoans().map(c=>c.lender)].filter(Boolean))].sort();
    const term=src.loanTerm==null||src.loanTerm===''?'':String(src.loanTerm),bd=String(src.buydown||'');
    return `<form class="crm-panel ch-form" id="admLostForm"><header><h3>${cur?`Edit lost loan <span class="rec-id-tag">${esc(cur.id)}</span>`:'Add a lost loan'}</h3><button type="button" class="adm-link" data-action="ls-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      ${sec('Client')}<label class="wide">Contact<select name="leadId"><option value="">New contact from the first and last name below</option>${chLeads().map(l=>`<option value="${esc(l.id)}" ${l.id===leadId?'selected':''}>${esc([l.lastName,l.firstName].filter(Boolean).join(', ')||l.name||l.email)}${l.email?' · '+esc(l.email):''} · ${esc(l.id)}${l.archived?' (archived)':''}</option>`).join('')}</select><small class="adm-muted">First and last name come from the contact. A lead still being worked moves to the Lost stage.</small></label>
      <label>First Name<input name="firstName" maxlength="60" value="${esc(lead?lead.firstName:(pre.firstName||''))}" ${lead?'disabled':''}></label><label>Last Name<input name="lastName" maxlength="80" value="${esc(lead?lead.lastName:(pre.lastName||''))}" ${lead?'disabled':''}></label>
      ${sec('Why we lost it')}${dsel('lostReason','Why We Lost It','lost.reason')}${inp('lostDate','Date We Lost It','type="date" min="1990-01-01"')}<label class="wide">Notes<textarea name="notes" maxlength="1000" rows="2" data-autogrow>${v('notes')}</textarea></label>
      ${sec('Their loan')}${inp('lender','Lender They Went With','maxlength="120" list="lsLenders"')}${inp('loanOfficer','Their Loan Officer','maxlength="80"')}${dsel('loanType','Loan Type','loan.loanType')}${dsel('loanPurpose','Loan Purpose','loan.loanPurpose')}${inp('interestRate','Interest Rate (%)','type="number" min="0" max="20" step="0.001" inputmode="decimal" placeholder="Blank if not known"')}<label>Loan Term<select name="loanTerm"><option value="">—</option>${MockAPI.dd('loan.loanTerm',term).map(t=>`<option value="${esc(t)}" ${t===term?'selected':''}>${esc(t)} Yr</option>`).join('')}</select></label>${dsel('rateType','Fixed/ARM','loan.rateType')}<label>Buydown Type<select name="buydown">${opt(MockAPI.dd('loan.buydown',bd),bd)}</select></label>${[1,2,3,4].map(i=>`<label>${['1st','2nd','3rd','4th'][i-1]} Int Rate<input id="lsRate${i}" disabled title="Worked out: interest rate minus the buydown for year ${i}"></label>`).join('')}${inp('closingDate','Closing Date','type="date" min="1990-01-01"')}${inp('creditScore','Credit Score','type="number" min="300" max="850" step="1" inputmode="numeric" placeholder="300–850"')}${inp('miPayment','MI Payment (monthly)','type="number" min="0" step="0.01" inputmode="decimal"')}
      ${sec('Amounts')}${money('loanAmount','Loan Amount')}${money('outstandingBalance','Outstanding Loan Amount')}${money('salePrice','Sale Price')}${money('currentValue','Current Market Value')}
      ${sec('Property')}<label class="wide">Property Address<input name="address" maxlength="200" value="${v('address')}" placeholder="Street address"></label>${inp('city','City','maxlength="80" list="clCities"')}${dsel('state','State','loan.state')}${inp('zip','Zip Code','maxlength="10" inputmode="numeric" placeholder="89138" pattern="\\d{5}(-\\d{4})?"')}${dsel('occupancy','Occupancy Type','loan.occupancy')}${dsel('structure','House Structure','loan.structure')}${inp('realtor','Realtor','maxlength="120"')}
      <datalist id="lsLenders">${lenders.map(b=>`<option value="${esc(b)}">`).join('')}</datalist><datalist id="clCities">${['Las Vegas','Henderson','North Las Vegas','Boulder City','Mesquite','Pahrump'].map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
      </div><p class="adm-muted ch-note">Every loan field is optional: fill in what you know. With the interest rate, loan type, term, loan amount and closing date, Refi Opportunities can tell you when this client would save by refinancing with you. Without a rate it shows as Rate unknown.</p><div class="crm-form-foot"><button class="adm-mini">${cur?'Save changes':'Add lost loan'}</button></div></form>`;}
  /* ARM Records (Dec 27, 2026, Data menu, admins only): adjustable-rate terms from recorded Deeds of Trust / ARM riders.
     Upload a purchased copy (PDF or page photos); AI reads the terms; check and save. See arm-records.js. */
  const ARM={rows:null,loading:false,busy:'',draft:null,err:''};
  const ARM_F=[['address','Property address'],['city','City'],['parcel','Parcel (APN)'],['instrument','Instrument #'],['recorded_date','Recorded','date'],['borrower','Borrower'],['lender','Lender'],['loan_amount','Loan amount','num'],['loan_type','Loan type'],['initial_rate','Initial rate %','num'],['index_name','Index'],['margin','Margin %','num'],['first_change_date','First change date','date'],['adjust_months','Adjusts every (months)','num'],['first_cap','First cap %','num'],['periodic_cap','Periodic cap %','num'],['lifetime_cap','Lifetime cap %','num'],['max_rate','Max rate %','num'],['min_rate','Min rate %','num'],['term_months','Term (months)','num'],['notes','Notes']];
  function armLoad(force){if(ARM.loading||(ARM.rows&&!force))return;ARM.loading=true;Promise.resolve(MockAPI.arm?MockAPI.arm('list'):null).then(r=>{ARM.loading=false;ARM.rows=r&&r.ok?r.rows:[];ARM.err=r&&!r.ok?r.error:'';if(A.tab==='arm')paint();}).catch(()=>{ARM.loading=false;ARM.rows=[];});}
  function admArm(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">ARM records are saved in the database. Sign in as an admin on the live site.</p>`;armLoad();
    const rows=ARM.rows||[],today=new Date().toLocaleDateString('en-CA'),yr=(()=>{const d=new Date();d.setFullYear(d.getFullYear()+1);return d.toLocaleDateString('en-CA');})();
    const soon=rows.filter(r=>r.first_change_date&&r.first_change_date>=today&&r.first_change_date<=yr).length;
    const n=v=>v==null||v===''?'—':v,p=v=>v==null||v===''?'—':(+Number(v).toFixed(3))+'%';
    const d=ARM.draft,form=d?`<form class="crm-panel arm-form" id="armForm"><header><h3>${d.id?'Edit ARM record':'Check the terms and save'}</h3>${d.fileName?`<span class="adm-muted">From ${esc(d.fileName)}${d.isArm===false?' · <b>The AI did not find an adjustable-rate rider in this document.</b>':''}</span>`:''}</header>
      <div class="arm-grid">${ARM_F.map(([k,l,t])=>`<label>${esc(l)}<input name="${k}" ${t==='num'?'inputmode="decimal"':t==='date'?'type="date"':''} value="${esc(d[k]??'')}"></label>`).join('')}</div>
      <div class="arm-actions"><button class="adm-btn">Save</button><button type="button" class="adm-link" data-arm="cancel">Cancel</button></div></form>`:'';
    const body=ARM.loading&&!ARM.rows?'<p class="adm-muted">Loading…</p>':`<table class="adm-table arm-table"><thead><tr><th>Property</th><th>Recorded</th><th>Lender</th><th>Loan amount</th><th>Initial rate</th><th>Index</th><th>Margin</th><th>First change</th><th>Adjusts</th><th>Caps (first / periodic / life)</th><th>Max rate</th><th>Source</th><th>#</th></tr></thead><tbody>${rows.map(r=>{const up=r.first_change_date&&r.first_change_date>=today&&r.first_change_date<=yr;return `<tr${up?' class="arm-soon"':''}>
      <td data-sort="${esc(r.address||'')}"><b>${esc(r.address||r.instrument||'')}</b><small class="adm-muted">${esc([r.city,r.borrower].filter(Boolean).join(' · '))}</small></td>
      <td data-sort="${esc(r.recorded_date||'')}">${esc(r.recorded_date?chDate(r.recorded_date):'—')}<small class="adm-muted">${esc(r.instrument||'')}</small></td><td>${esc(n(r.lender))}</td>
      <td data-sort="${r.loan_amount??''}" class="cl-num">${r.loan_amount?usd(r.loan_amount):'—'}</td><td data-sort="${r.initial_rate??''}" class="cl-num">${p(r.initial_rate)}</td><td>${esc(n(r.index_name))}</td><td data-sort="${r.margin??''}" class="cl-num">${p(r.margin)}</td>
      <td data-sort="${esc(r.first_change_date||'')}">${esc(r.first_change_date?chDate(r.first_change_date):'—')}${up?'<small class="arm-tag">Within 12 months</small>':''}</td><td data-sort="${r.adjust_months??''}">${r.adjust_months?r.adjust_months+' mo':'—'}</td>
      <td>${[r.first_cap,r.periodic_cap,r.lifetime_cap].map(v=>v==null?'—':(+v)+'%').join(' / ')}</td><td data-sort="${r.max_rate??''}" class="cl-num">${p(r.max_rate)}</td><td>${esc(r.source||'')}</td>
      <td class="arm-row-act"><button type="button" class="adm-link" data-arm="edit" data-id="${r.id}">Edit</button>${r.file_key?`<button type="button" class="adm-link" data-arm="file" data-id="${r.id}">File</button>`:''}<button type="button" class="adm-link danger" data-arm="delete" data-id="${r.id}">Delete</button></td></tr>`;}).join('')||'<tr><td colspan="13" class="adm-empty">No ARM records yet. Upload a Deed of Trust with its Adjustable Rate Rider.</td></tr>'}</tbody></table>`;
    return `<section class="crm-panel arm-page"><header><h3>ARM Records</h3><span class="pd-agent-tag">Admins only</span></header>
      <p class="adm-muted">Adjustable-rate terms come from the <b>Adjustable Rate Rider</b> recorded with the Deed of Trust (the note itself is not recorded in Nevada). The Clark County Recorder shows only a summary online, so buy the copy from the Recorder's online records, then upload it here. A weekly automatic pull needs the Recorder's bulk image subscription or a data vendor.</p>
      <div class="arm-upload"><label class="adm-btn">${ARM.busy==='read'?'Reading…':'Upload document'}<input type="file" id="armFile" accept="application/pdf,image/*" multiple hidden ${ARM.busy?'disabled':''}></label><button type="button" class="adm-link" data-arm="new">Add by hand</button>
        <span class="adm-muted">${rows.length} record${rows.length===1?'':'s'}${soon?` · <b>${soon}</b> first rate change${soon===1?'':'s'} within 12 months`:''}</span></div>
      ${ARM.err?`<p class="adm-error">${esc(ARM.err)}</p>`:''}${form}${body}</section>`;}
  if(!window.__armBound){window.__armBound=true;
    const fileB64=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]);r.onerror=rej;r.readAsDataURL(f);});
    document.addEventListener('change',async e=>{if(e.target.id!=='armFile')return;const files=[...e.target.files];if(!files.length)return;ARM.busy='read';ARM.err='';paint();
      try{const payload={files:await Promise.all(files.map(async f=>({name:f.name,type:f.type,data:await fileB64(f)})))};const r=await MockAPI.arm('extract',payload);ARM.busy='';
        if(r&&r.ok)ARM.draft={...r.terms,fileKey:r.fileKey,fileName:r.fileName,isArm:r.isArm,aiText:r.aiText};else ARM.err=(r&&r.error)||'Could not read the document.';}catch(x){ARM.busy='';ARM.err='Could not read the document: '+(x.message||x);}paint();});
    document.addEventListener('submit',async e=>{if(e.target.id!=='armForm')return;e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const d=ARM.draft||{};
      const r=await MockAPI.arm('save',{...f,id:d.id,fileKey:d.fileKey,fileName:d.fileName,aiText:d.aiText});if(r&&r.ok){ARM.rows=r.rows;ARM.draft=null;ARM.err='';}else ARM.err=(r&&r.error)||'Could not save.';paint();});
    document.addEventListener('click',async e=>{const b=e.target.closest('[data-arm]');if(!b)return;const a=b.dataset.arm,id=Number(b.dataset.id);
      if(a==='new'){ARM.draft={};paint();}else if(a==='cancel'){ARM.draft=null;paint();}
      else if(a==='edit'){ARM.draft={...(ARM.rows||[]).find(r=>r.id===id)};paint();window.scrollTo({top:0,behavior:'smooth'});}
      else if(a==='delete'){if(!confirm('Delete this ARM record and its saved file?'))return;const r=await MockAPI.arm('delete',{id});if(r&&r.ok){ARM.rows=r.rows;paint();}}
      else if(a==='file'){const r=await MockAPI.arm('file',{id});if(!r||!r.ok){ARM.err=(r&&r.error)||'No file.';paint();return;}const bin=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bin],{type:r.type}));window.open(url,'_blank');}});}
  /* Work Hours (Dec 29, 2026, Settings menu, admins only): hours per day for Janardhan and Nikhil (active: requesting,
     reading, testing) and the build time of Claude / Cursor (passive), from docs/work-log.json (git history) plus live
     admin activity on the site. Any day's estimate can be replaced with real minutes. See work-hours.js. */
  const WH={log:null,srv:null,loading:false,err:''};
  function whLoad(force){if(WH.loading||(WH.log&&WH.srv&&!force))return;WH.loading=true;
    Promise.all([fetch('/docs/work-log.json',{credentials:'include',cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null),Promise.resolve(MockAPI.work?MockAPI.work('get'):null)])
      .then(([l,s])=>{WH.loading=false;WH.log=l||{days:[]};WH.srv=s&&s.ok?s:{overrides:[],site:{}};WH.err=!l?'The development log could not be loaded.':s&&s.ok===false?s.error:'';if(A.tab==='work')paint();});}
  const whH=m=>{m=Math.round(Number(m)||0);const h=Math.floor(m/60),mm=m%60;return h?`${h}h ${String(mm).padStart(2,'0')}m`:`${mm}m`;};
  function admWork(){whLoad();if(!WH.log)return '<p class="adm-muted">Loading…</p>';
    const ov={};(WH.srv.overrides||[]).forEach(o=>{ov[o.day+'|'+o.person+'|'+o.kind]=o;});
    const site=WH.srv.site||{},daySet=new Set([...(WH.log.days||[]).map(d=>d.date),...Object.keys(site),...(WH.srv.overrides||[]).map(o=>o.day)]);
    const byDay=Object.fromEntries((WH.log.days||[]).map(d=>[d.date,d]));
    const rows=[...daySet].sort().reverse().map(date=>{const d=byDay[date]||{date,passiveMin:0,passiveOtherMin:0,requests:0,otherAiCommits:0,janardhanMerges:0,nikhilCommits:0,janardhanActiveMin:0,nikhilActiveMin:0,sessions:0};
      const val=(p,k,est)=>{const o=ov[date+'|'+p+'|'+k];return o?{m:o.minutes,edited:true,o}:{m:est,edited:false};};
      return {date,d,j:val('janardhan','active',d.janardhanActiveMin),n:val('nikhil','active',d.nikhilActiveMin),c:val('claude','passive',d.passiveMin),other:d.passiveOtherMin,site:site[date]||{}};});
    const sum=f=>rows.reduce((s,r)=>s+(Number(f(r))||0),0);
    const tot={j:sum(r=>r.j.m),n:sum(r=>r.n.m),c:sum(r=>r.c.m),o:sum(r=>r.other)};
    const cell=(r,p,k,v)=>`<td class="cl-num" data-sort="${v.m||0}"><input class="wh-in${v.edited?' edited':''}" inputmode="numeric" data-wh-day="${r.date}" data-wh-person="${p}" data-wh-kind="${k}" value="${v.edited?v.m:''}" placeholder="${v.m||0}" aria-label="${p} ${k} minutes on ${r.date}" title="${v.edited?`Entered by ${esc(v.o.updated_by||'admin')}`:'Estimate. Type minutes to replace it; clear to go back to the estimate.'}"><small>${whH(v.m)}${v.edited?' ✎':''}</small></td>`;
    const siteCell=s=>{const e=Object.entries(s);return e.length?e.map(([who,x])=>`<div><b>${esc(who)}</b> ${whH(x.activeMin)} <small class="adm-muted">${x.signIns} sign-in${x.signIns===1?'':'s'} · ${x.actions} action${x.actions===1?'':'s'}</small></div>`).join(''):'<span class="adm-muted">—</span>';};
    const fmtDay=s=>new Date(s+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
    return `<section class="crm-panel wh-page"><header><h3>Work Hours</h3><span class="pd-agent-tag">Admins only</span><button type="button" class="adm-mini" data-action="wh-csv" style="margin-left:auto">Export CSV</button></header>
      <p class="adm-muted"><b>Active</b> = time you spend asking for changes, reading replies and testing. <b>Passive</b> = time Claude or Cursor spent building. Built from the code history (updated with every change) plus admin activity on this site. Numbers in grey are estimates: type real minutes in any box to replace them; clear the box to go back to the estimate.</p>
      ${WH.err?`<p class="adm-error">${esc(WH.err)}</p>`:''}
      <div class="studio-stat-bar wh-stats"><div><b>${whH(tot.j)}</b><span>Janardhan, active</span></div><div><b>${whH(tot.n)}</b><span>Nikhil, active</span></div><div><b>${whH(tot.c)}</b><span>Claude, building (this workspace)</span></div><div><b>${whH(tot.o)}</b><span>Other Claude sessions &amp; Cursor</span></div><div><b>${rows.length}</b><span>Days</span></div></div>
      <table class="adm-table wh-table"><thead><tr><th>Day (Pacific)</th><th>Janardhan active</th><th>Nikhil active</th><th>Claude building</th><th>Other AI building</th><th>Changes</th><th>PRs merged</th><th>Admin activity on the site</th></tr></thead><tbody>
      ${rows.map(r=>`<tr><td data-sort="${r.date}"><b>${fmtDay(r.date)}</b><small class="adm-muted">${r.date}</small></td>${cell(r,'janardhan','active',r.j)}${cell(r,'nikhil','active',r.n)}${cell(r,'claude','passive',r.c)}<td class="cl-num" data-sort="${r.other}">${r.other?whH(r.other):'—'}</td><td class="cl-num" data-sort="${r.d.requests+r.d.otherAiCommits}">${r.d.requests+r.d.otherAiCommits}</td><td data-sort="${r.d.janardhanMerges+(r.d.nikhilMerges||0)}">${r.d.janardhanMerges?`Janardhan ${r.d.janardhanMerges}`:''}${r.d.janardhanMerges&&r.d.nikhilMerges?' · ':''}${r.d.nikhilMerges?`Nikhil ${r.d.nikhilMerges}`:''}${!r.d.janardhanMerges&&!r.d.nikhilMerges?'—':''}</td><td>${siteCell(r.site)}</td></tr>`).join('')}
      </tbody><tfoot><tr><th>Total</th><th class="cl-num">${whH(tot.j)}</th><th class="cl-num">${whH(tot.n)}</th><th class="cl-num">${whH(tot.c)}</th><th class="cl-num">${whH(tot.o)}</th><th class="cl-num">${sum(r=>r.d.requests+r.d.otherAiCommits)}</th><th colspan="2"></th></tr></tfoot></table>
      <details class="wh-method"><summary>How the numbers are worked out</summary><ul><li><b>Building (passive):</b> ${esc((WH.log.method||{}).passive||'')}</li><li><b>Janardhan active:</b> ${esc((WH.log.method||{}).janardhanActive||'')}</li><li><b>Nikhil active:</b> ${esc((WH.log.method||{}).nikhilActive||'')}</li><li><b>Admin activity on the site:</b> sign-ins and recorded admin actions; actions under 15 minutes apart count as one sitting, each from 5 minutes before.</li><li>Log last built ${WH.log.generatedAt?esc(new Date(WH.log.generatedAt).toLocaleString()):'—'}.</li></ul></details></section>`;}
  if(!window.__whBound){window.__whBound=true;
    document.addEventListener('change',async e=>{const i=e.target;if(!i.dataset||!i.dataset.whDay)return;i.disabled=true;
      const r=await MockAPI.work('set',{day:i.dataset.whDay,person:i.dataset.whPerson,kind:i.dataset.whKind,minutes:i.value.trim()});i.disabled=false;
      if(r&&r.ok){WH.srv=r;feedback(i.value.trim()?'Saved.':'Back to the estimate.');paint();}else feedback((r&&r.error)||'Could not save.');});
    document.addEventListener('click',e=>{if(!e.target.closest('[data-action="wh-csv"]')||!WH.log)return;
      const t=$('.wh-table');if(!t)return;const rows=[...t.querySelectorAll('tr')].map(tr=>[...tr.children].map(td=>{const inp=td.querySelector('input');return '"'+String(inp?(inp.value||inp.placeholder):td.innerText.replace(/\s+/g,' ').trim()).replace(/"/g,'""')+'"';}).join(','));
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.join('\n')],{type:'text/csv'}));a.download='work-hours.csv';a.click();});}
  /* Branding (Dec 27, 2026, Settings menu, admins only): names, licenses, phone, domain, colors and images, so the site
     can be set up for another agent without code changes. The Worker applies them (brand.js). */
  const BR={s:null,loading:false,msg:'',busy:''};
  function brLoad(force){if(BR.loading||(BR.s&&!force))return;BR.loading=true;Promise.resolve(MockAPI.brand?MockAPI.brand('get'):null).then(r=>{BR.loading=false;BR.s=r&&r.ok?r:{error:(r&&r.error)||'Could not load the branding.'};if(A.tab==='brand')paint();}).catch(()=>{BR.loading=false;});}
  function admBrand(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Branding is saved in the database. Sign in as an admin on the live site.</p>`;brLoad();const s=BR.s;
    if(!s)return '<p class="adm-muted">Loading…</p>';if(s.error)return `<p class="adm-error">${esc(s.error)}</p>`;
    const fld=([k,l,h])=>{const color=/Color$/.test(k),v=s.saved[k]||'';return `<label class="br-field"><span>${esc(l)}</span>${color?`<span class="br-color"><input type="color" data-br-color="${k}" value="${esc(v||s.defaults[k])}"><input name="${k}" value="${esc(v)}" placeholder="${esc(s.defaults[k])}"></span>`:`<input name="${k}" value="${esc(v)}" placeholder="${esc(s.defaults[k])}">`}${h?`<small>${esc(h)}</small>`:''}</label>`;};
    const img=i=>`<div class="br-img"><div class="br-thumb">${i.set?`<img src="/brand-file/${i.key}?v=${s.version}" alt="">`:i.original?`<img src="${esc(i.original)}" alt="">`:'<span>None</span>'}</div><div><b>${esc(i.label)}</b><small class="adm-muted">${i.set?'Replaced'+(i.name?' with '+esc(i.name):''):i.original?'Original':'Not set'}</small>
      <div class="br-img-act"><label class="adm-link">${BR.busy===i.key?'Uploading…':'Upload'}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif" data-br-upload="${i.key}" hidden></label>${i.set?`<button type="button" class="adm-link danger" data-br-reset="${i.key}">Use original</button>`:''}</div></div></div>`;
    return `<section class="crm-panel br-page"><header><h3>Branding</h3><span class="pd-agent-tag">Admins only</span></header>
      <p class="adm-muted">Set up the website for any agent. Leave a box empty to keep the current text (shown in grey). Saved changes show everywhere within about a minute: pages, menus, emails, SEO pages, robots.txt and llms.txt. Try it on QA first.</p>
      <form id="brForm"><div class="br-grid">${s.fields.map(fld).join('')}</div>
      <label class="br-field wide"><span>Other text to replace</span><textarea name="custom" rows="4" placeholder="One per line:  old text => new text   (for example: Las Vegas Valley => Phoenix area)">${esc(s.custom||'')}</textarea><small>For anything not listed above. At least 3 characters on the left.</small></label>
      <div class="arm-actions"><button class="adm-btn">Save branding</button>${BR.msg?`<span class="adm-muted">${esc(BR.msg)}</span>`:''}</div></form>
      <h4 class="br-h">Images</h4><p class="adm-muted">Upload a replacement for any image; it is served at the original address, so every page uses it. Up to 6 MB each.</p>
      <div class="br-imgs">${s.images.map(img).join('')}</div>
      <p class="adm-muted br-note">Not covered here: the MLS feed and its market (cities, map area), the Trestle keys, the email sender address and Twilio number (Cloudflare secrets), and the legal pages' wording beyond the names above. See Admin guide → Branding.</p></section>`;}
  if(!window.__brBound){window.__brBound=true;
    document.addEventListener('input',e=>{const c=e.target.dataset&&e.target.dataset.brColor;if(c){const t=document.querySelector(`#brForm input[name="${c}"]`);if(t)t.value=e.target.value;}});
    document.addEventListener('submit',async e=>{if(e.target.id!=='brForm')return;e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const {custom,...fields}=f;
      const r=await MockAPI.brand('save',{fields,custom});if(r&&r.ok){BR.s=r;BR.msg='Saved. Reload the page in a minute to see it.';}else BR.msg=(r&&r.error)||'Could not save.';paint();});
    document.addEventListener('change',async e=>{const k=e.target.dataset&&e.target.dataset.brUpload;if(!k)return;const file=e.target.files[0];if(!file)return;BR.busy=k;paint();
      const data=await new Promise(res=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result).split(',')[1]);fr.readAsDataURL(file);});
      const r=await MockAPI.brand('upload',{slot:k,name:file.name,type:file.type,data});BR.busy='';if(r&&r.ok)BR.s=r;else BR.msg=(r&&r.error)||'Could not upload.';paint();});
    document.addEventListener('click',async e=>{const b=e.target.closest('[data-br-reset]');if(!b)return;const r=await MockAPI.brand('reset',{slot:b.dataset.brReset});if(r&&r.ok){BR.s=r;paint();}});}
  function admLost(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Lost clients are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const all=MockAPI.getLostLoans(),years=[...new Set(all.map(c=>c.year).filter(Boolean))].sort((a,b)=>b-a);
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}"><option value="">${label}</option>${list.map(x=>`<option ${String(A[name])===String(x)?'selected':''}>${esc(x)}</option>`).join('')}${BLANK_OPT(A[name])}</select>`;
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="admLostFilters" onsubmit="return false"><label class="adm-search"><input name="lsQ" value="${esc(A.lsQ||'')}" placeholder="Search name, lender, address, notes…" aria-label="Search lost clients"></label>${sel('lsYear','Any year',years)}${sel('lsType','Any loan type',MockAPI.dd('loan.loanType',''))}${sel('lsReason','Any reason',MockAPI.dd('lost.reason',''))}</form>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="ls-edit" data-id="new">+ Add lost loan</button><button type="button" class="adm-mini ghost" data-action="rf-open-list" data-st="active">Refi Opportunities</button><button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="lost_loans">Export CSV</button></div></div>
      ${lsForm()}<div id="lsResults">${lsRows()}</div>`;}
  function lsRatePreview(f){const v=clBuydownRates(f.elements.interestRate?.value,f.elements.buydown?.value);[1,2,3,4].forEach(i=>{const o=$('#lsRate'+i);if(o)o.value=v[i-1];});}
  async function lsDo(action,t){const id=t.dataset.id;
    if(action==='ls-edit'){Object.assign(A,{tab:'lost',lostEdit:id});if(id!=='new')A.lostPrefill=null;C.lead=null;paint();setTimeout(()=>{const f=$('#admLostForm');if(f){lsRatePreview(f);f.scrollIntoView({block:'start',behavior:'smooth'});f.elements.leadId?.focus();}},0);return true;}
    if(action==='ls-cancel'){A.lostEdit=null;A.lostPrefill=null;paint();return true;}
    if(action==='ls-del'){const c=MockAPI.getLostLoans().find(x=>x.id===id);if(!confirm(`Delete lost loan ${id}${c?.lender?' ('+c.lender+')':''}? This cannot be undone. The contact is kept.`))return true;const res=await MockAPI.deleteLostLoan(id);feedback(res&&res.ok===false?res.error:'Lost loan deleted.');if(A.lostEdit===id)A.lostEdit=null;paint();return true;}
    if(action==='ls-add-for-lead'){Object.assign(A,{tab:'lost',lostEdit:'new',lostPrefill:{leadId:id},lsQ:'',lsYear:'',lsType:'',lsReason:''});C.lead=null;paint();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    return false;}
  async function lsSubmit(f){const d=Object.fromEntries(new FormData(f));if(A.lostEdit&&A.lostEdit!=='new')d.id=A.lostEdit;
    const res=await MockAPI.saveLostLoan(d);if(res&&res.ok===false){feedback(res.error||'Not saved.');return;}
    A.lostEdit=null;A.lostPrefill=null;feedback(d.leadId?'Lost loan saved.':'Lost loan saved, and a new contact was created for it.');paint();}
  function rfInput(e){const el=e.target;
    if(el.dataset&&el.dataset.rfTrack){if(e.type==='change'&&el.value)rfTrack(el.dataset.rfTrack,el.value);return true;}
    const rf=el.closest('#admRefiFilters');if(rf&&el.name){A[el.name]=el.value;const r=$('#rfResults');if(r){r.innerHTML=rfRows();}return true;}
    const lf=el.closest('#admLostFilters');if(lf&&el.name){A[el.name]=el.value;const r=$('#lsResults');if(r)r.innerHTML=lsRows();return true;}
    const hf=el.closest('#admRateHist');if(hf&&el.name){if(e.type==='change'){A.rtHist=el.value;paint();}return true;}
    const rt=el.closest('#admRateForm');if(rt){if(el.name==='noteRate'||el.name==='buydown')rtPreview(rt);return false;}
    const lsf=el.closest('#admLostForm');if(lsf){
      if(el.name==='leadId'&&e.type==='change'){const l=(MockAPI.getLeads()||[]).find(x=>x.id===el.value);['firstName','lastName'].forEach(k=>{const i=lsf.elements[k];i.disabled=!!l;i.value=l?(l[k]||''):'';});return true;}
      if(el.name==='interestRate'||el.name==='buydown')lsRatePreview(lsf);return false;}
    return false;}
  /* Overview and CRM Dashboard panels (movable with Customize layout). */
  /* Overview: contacts in escrow and hot leads. Each row opens the contact; "See all" opens Contacts filtered. */
  function ovContactsPanels(){let all=[];try{all=crmAll();}catch{return '';}if(DataPorts.mode!=='database')return '';
    const today=MockAPI.localDay(new Date().toISOString()),openTasks=new Map();(MockAPI.getTasks()||[]).filter(t=>t.leadId&&t.status!=='Done').forEach(t=>{const c=openTasks.get(t.leadId)||{open:0,today:0,late:0};c.open++;if(taskDueToday(t))c.today++;else if(taskOverdue(t))c.late++;openTasks.set(t.leadId,c);});
    /* Task counts for a contact: due today, overdue (red), then all open tasks. */
    const tk=l=>{const c=openTasks.get(l.id);if(!c)return '';return [c.today?`<em class="today">${c.today} due today</em>`:'',c.late?`<em class="late">${c.late} overdue</em>`:'',`${c.open} open task${c.open===1?'':'s'}`].filter(Boolean).join(' · ');};
    const ago=v=>{if(!v)return '—';const d=Math.floor((Date.now()-Date.parse(v))/86400000);return d<=0?'today':d===1?'yesterday':d<30?d+' days ago':crmDate(v);};
    const nm=l=>l.name||[l.firstName,l.lastName].filter(Boolean).join(' ')||l.email||l.id;
    const row=(l,extra)=>`<li><button type="button" class="ov-ct" data-action="ov-lead" data-id="${esc(l.id)}"><b>${esc(nm(l))}</b><small>${extra(l)}</small></button>${l.phone?`<a class="ov-ct-call" href="tel:${esc(String(l.phone).replace(/[^\d+]/g,''))}" title="Call ${esc(l.phone)}">${esc(l.phone)}</a>`:''}</li>`;
    const fu=l=>l.nextFollowUp?`${l.nextFollowUp<today?'<em class="late">Follow-up overdue</em>':'Follow-up '+esc(crmDate(l.nextFollowUp))}`:'<em class="none">No follow-up set</em>';
    const esc_=crmAll().filter(crmInEscrow).sort((a,b)=>String(a.nextFollowUp||'9').localeCompare(String(b.nextFollowUp||'9')));
    const hot=all.filter(l=>l.heat==='Hot'&&crmOpenLead(l)).sort((a,b)=>(b.score||0)-(a.score||0));
    const panel=(title,ins,list,extra,empty)=>`<section class="adm-panel ov-contacts"><header><h3>${title}</h3><span class="ov-n" aria-label="${list.length} contacts">${list.length}</span>${list.length?`<button type="button" data-action="ov-see" data-ins="${ins}">See all ↗</button>`:''}</header>
      ${list.length?`<ul class="ov-ct-list">${list.slice(0,8).map(l=>row(l,extra)).join('')}</ul>${list.length>8?`<p class="adm-muted ov-more">+${list.length-8} more</p>`:''}`:`<p class="crm-empty">${empty}</p>`}</section>`;
    return `<div class="adm-row">${panel('In escrow','escrow',esc_,l=>[esc(l.transactionType||l.type||''),l.assignedTo?esc(l.assignedTo):'',fu(l),tk(l)].filter(Boolean).join(' · '),'No contacts are under contract right now.')}
      ${panel('Hot leads','hot',hot,l=>[`Score ${l.score||0}`,esc(l.status||''),'Last activity '+ago(l.lastActivity||l.submittedAt),fu(l),tk(l)].filter(Boolean).join(' · '),'No hot leads right now.')}</div>`;}
  /* License & IDs on the Overview: Realtor public ID, state license, and the days left until the license expires
     (amber within 90 days, red within 30). Editable here; saved in settings (agent_ids). */
  function licPanel(){const v=MockAPI.getAgentIds&&MockAPI.getAgentIds();if(!v)return '';
    const today=MockAPI.localDay(new Date().toISOString()),exp=v.licenseExpires||'',days=exp?Math.round((Date.parse(exp+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000):null;
    const st=days==null?['','Not set']:days<0?['bad',`Expired ${(-days).toLocaleString()} day${days===-1?'':'s'} ago`]:days<=30?['bad',`${days} day${days===1?'':'s'} left · renew now`]:days<=90?['warn',`${days} days left · renew soon`]:['ok',`Valid · ${days.toLocaleString()} days left`];
    const fd=d=>d?new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'2-digit',day:'2-digit',year:'numeric'}):'—';
    const row=(label,val,copy)=>`<div class="lic-row"><span>${label}</span><b>${esc(val||'—')}</b>${copy&&val?`<button type="button" class="adm-link lic-copy" data-action="lic-copy" data-v="${esc(val)}" title="Copy ${label}">Copy</button>`:''}</div>`;
    return `<div class="adm-row"><section class="adm-panel lic-ov"><header><h3>License &amp; IDs</h3>${A.licEdit?'':'<button type="button" data-action="lic-edit">Edit</button>'}</header>
      ${A.licEdit?`<form id="licForm" class="lic-form" data-nospell><label>Realtor Public ID<input name="realtorPublicId" value="${esc(v.realtorPublicId||'')}"></label><label>Agent State License ID<input name="stateLicense" value="${esc(v.stateLicense||'')}"></label><label>Agent License Expiry Date<input type="date" name="licenseExpires" value="${esc(exp)}"></label><div class="lic-acts"><button class="adm-btn">Save</button><button type="button" class="adm-mini ghost" data-action="lic-edit">Cancel</button></div></form>`
      :`${row('Realtor Public ID',v.realtorPublicId,1)}${row('Agent State License ID',v.stateLicense,1)}<div class="lic-row"><span>Agent License Expiry Date</span><b>${fd(exp)}</b><em class="lic-st ${st[0]}">${st[1]}</em></div>`}</section></div>`;}
  function rfOverviewPanel(){const d=rfData();if(!d||DataPorts.mode!=='database')return '';const s=d.summary;
    const top=d.rows.filter(r=>!r.hidden&&!r.dnc&&(r.status==='Hot'||r.status==='Warm')).slice(0,4);
    const steps=d.rows.filter(r=>!r.hidden&&!r.dnc&&r.stepUp&&r.stepUp.days<=d.settings.stepUpDays).sort((a,b)=>a.stepUp.days-b.stepUp.days).slice(0,2);
    return `<div class="adm-row"><section class="adm-panel rf-ov"><header><h3>Refi opportunities</h3><button data-action="rf-open-list" data-st="active">Open ↗</button></header>
      ${d.rates.length?`<button type="button" class="rf-ov-big" data-action="rf-open-list" data-st="Hot"><b>${s.hot}</b> hot · <b>${s.warm}</b> warm · <b>${s.stepUps}</b> buydown step-up${s.stepUps===1?'':'s'} in ${d.settings.stepUpDays} days</button>
      <ul class="adm-todo rf-ov-list">${top.map(r=>`<li><div><b>${esc(r.name)}</b><span>${rfBadge(r.status)} ${esc(rfLine(r))}</span></div>${r.openTaskId?'<small class="adm-muted">Task open</small>':`<button class="adm-mini" data-action="rf-task" data-id="${esc(r.refId)}">Task</button>`}</li>`).join('')}${steps.map(r=>`<li><div><b>${esc(r.name)}</b><span>Year ${r.stepUp.year} starts ${esc(chDate(r.stepUp.date))}: payment up ~${usd(r.stepUp.increase)}/mo</span></div>${r.openTaskId?'<small class="adm-muted">Task open</small>':`<button class="adm-mini" data-action="rf-task" data-id="${esc(r.refId)}">Task</button>`}</li>`).join('')}</ul>${top.length||steps.length?'':'<p class="adm-empty">No client is in refi range at today’s rates.</p>'}
      <p class="adm-muted rf-ov-foot">Rates as of ${esc(chDate(s.lastRate))} · <button type="button" class="adm-link" data-action="adm-tab" data-tab="rates">Update rates</button></p>`
      :`<p class="adm-empty">Add today’s rates to see which clients could save by refinancing.</p><button type="button" class="adm-mini" data-action="adm-tab" data-tab="rates">Add today’s rates</button>`}</section></div>`;}
  function rfCrmPanel(){const d=rfData();if(!d)return '';const top=d.rows.filter(r=>!r.hidden&&!r.dnc&&(r.status==='Hot'||r.status==='Warm')).slice(0,8);
    return `<section class="crm-panel"><header><h3>Refi opportunities</h3><button type="button" class="adm-link" data-action="rf-open-list" data-st="active">View all</button></header>${d.rates.length?`<ul class="crm-mini-list rf-mini">${top.map(r=>`<li><button type="button" class="crm-mini-lead" data-action="crm-open" data-id="${esc(r.leadId)}"><span class="crm-avatar">${esc(initials(r.name||'?'))}</span><span><b>${esc(r.name)}</b><small>${rfPct(r.noteRate)} → ${rfPct(r.todayRate)}${r.savings!=null?` · saves ~${usd(r.savings)}/mo`:''}${r.breakeven!=null?` · ${r.breakeven} mo`:''}</small></span></button>${rfBadge(r.status)}${r.openTaskId?'':`<button type="button" class="adm-mini" data-action="rf-task" data-id="${esc(r.refId)}" title="Priority 1 task, due today">Task</button>`}</li>`).join('')}</ul>${top.length?'':'<p class="crm-empty">No client is in refi range at today’s rates.</p>'}`:`<p class="crm-empty">Add today’s rates to see who could save. <button type="button" class="adm-link" data-action="adm-tab" data-tab="rates">Today’s Rates</button></p>`}</section>`;}
  /* ======================= Admin → Review → Builder Rate Offers (builder-rates.js) ======================= */
  const brData=()=>(MockAPI.getBuilderRates&&MockAPI.getBuilderRates())||{offers:[],sources:[]};
  const brPct=n=>rate3(n);
  const brDay=d=>d?esc(chDate(d)):'<span class="adm-muted">—</span>';
  const BR_ST={New:'test',Verified:'',Rejected:'skip',Expired:'skip'};
  const brToday=()=>MockAPI.localDay?MockAPI.localDay(new Date()):new Date().toISOString().slice(0,10);
  const brEnd=o=>o.endDate||o.closeBy||'';
  function brFiltered(){const q=String(A.brQ||'').toLowerCase().trim(),st=A.brSt||'open';
    return brData().offers.filter(o=>(st==='all'||(st==='open'?['New','Verified'].includes(o.status):o.status===st))&&(!A.brBuilder||o.builder===A.brBuilder)&&(!A.brProg||o.program===A.brProg)
      &&(!q||[o.builder,o.lender,o.title,o.program,o.term,o.conditions,o.communities,o.closingCredit].join(' ').toLowerCase().includes(q)))
      .sort((a,b)=>(a.status==='New'?0:1)-(b.status==='New'?0:1)||String(a.builder).localeCompare(String(b.builder))||(a.rate??99)-(b.rate??99));}
  function brRows(){const D=brData(),ls=brFiltered(),today=brToday(),soon=new Date(Date.now()+7*864e5).toISOString().slice(0,10);
    const ver=D.offers.filter(o=>o.status==='Verified'),low=ver.filter(o=>o.rate!=null).sort((a,b)=>(a.year1Rate??a.rate)-(b.year1Rate??b.rate))[0],errs=D.sources.filter(s=>s.active&&s.lastStatus==='Error').length;
    const kpi=(label,val,note,st)=>`<button type="button" class="pc-kpi${A.brSt===st?' on':''}" data-action="br-filter" data-st="${st}"><span>${label}</span><b>${val}</b>${note?`<small>${note}</small>`:''}</button>`;
    return `<div class="ch-kpis br-kpis">${kpi('VERIFIED OFFERS',ver.length,'checked against the builder','Verified')}${kpi('NEW · TO VERIFY',D.offers.filter(o=>o.status==='New').length,'found by scan, paste or research','New')}
      <div><span>LOWEST VERIFIED RATE</span><b>${low?brPct(low.year1Rate??low.rate):'—'}</b><small>${low?esc(low.builder)+(low.year1Rate!=null&&low.year1Rate!==low.rate?' · year 1':''):'verify offers to see it'}</small></div>
      <div><span>ENDING IN 7 DAYS</span><b>${D.offers.filter(o=>['New','Verified'].includes(o.status)&&brEnd(o)&&brEnd(o)>=today&&brEnd(o)<=soon).length}</b></div>
      ${kpi('BUILDER PAGES',D.sources.filter(s=>s.active).length,errs?`<em class="late">${errs} could not be read</em>`:'scanned for offers','sources')}</div>
      <div class="adm-table-wrap"><table data-total="${D.offers.length}" class="adm-table br-table"><thead><tr><th>Builder</th><th>Lender</th><th>Offer</th><th>Program / Term</th><th>Rate</th><th>APR</th><th>Closing Credit</th><th>Ends (sign by)</th><th>Close By</th><th>Status</th><th>Homes</th><th>Starts</th><th>Conditions</th><th>Found</th><th></th></tr></thead><tbody>
      ${ls.map(o=>{const ended=brEnd(o)&&brEnd(o)<today;return `<tr class="${o.status==='New'?'br-new':''}${ended?' br-ended':''}"><td><b>${esc(o.builder)}</b></td><td>${esc(o.lender||'—')}</td>
        <td class="br-title">${o.sourceUrl?`<a href="${esc(o.sourceUrl)}" target="_blank" rel="noopener">${esc(o.title||'Offer')} ↗</a>`:esc(o.title||'Offer')}${o.communities?`<small class="adm-muted ch-id">${esc(o.communities)}</small>`:''}</td>
        <td>${o.rate==null&&o.year1Rate==null?'<span class="br-cc">Closing-cost incentive</span>':esc([o.program,o.term].filter(Boolean).join(' · ')||'—')}${o.rateType?`<small class="adm-muted ch-id">${esc(o.rateType)}${o.buydown?' '+esc(o.buydown):''}</small>`:''}</td>
        <td data-sort="${o.year1Rate??o.rate??''}" class="cl-num"><b>${brPct(o.rate)}</b>${o.year1Rate!=null&&o.year1Rate!==o.rate?`<small class="ch-id br-y1">${brPct(o.year1Rate)} year 1</small>`:''}</td><td data-sort="${o.apr??''}" class="cl-num">${brPct(o.apr)}</td>
        <td class="cp-note">${esc(o.closingCredit||'—')}</td><td data-sort="${esc(o.endDate)}" class="cl-nowrap">${brDay(o.endDate)}${ended?'<small class="ch-id late">ended</small>':''}</td><td data-sort="${esc(o.closeBy)}" class="cl-nowrap">${brDay(o.closeBy)}</td>
        <td><span class="gr-st ${BR_ST[o.status]??''}">${esc(o.status)}</span>${o.verifiedBy?`<small class="adm-muted ch-id">${esc(o.verifiedBy)}</small>`:''}</td><td class="cp-note">${esc(o.homeType||'—')}</td><td class="cl-nowrap">${brDay(o.effectiveDate)}</td><td class="cp-note br-cond">${esc(o.conditions||'')}</td>
        <td class="cl-nowrap">${esc(o.foundBy||'')}<small class="adm-muted ch-id">last seen ${esc(chDate(String(o.lastSeen||'').slice(0,10)))}</small></td>
        <td class="adm-edit-col cl-nowrap">${o.status!=='Verified'?`<button type="button" class="adm-mini" data-action="br-status" data-id="${esc(o.id)}" data-st="Verified">Verify</button> `:''}${o.status!=='Rejected'?`<button type="button" class="adm-mini ghost" data-action="br-status" data-id="${esc(o.id)}" data-st="Rejected">Reject</button> `:''}<button type="button" class="adm-link" data-action="br-edit" data-id="${esc(o.id)}">Edit</button></td></tr>`;}).join('')||`<tr><td colspan="15" class="adm-empty">${D.offers.length?'No offers match these filters.':'No offers yet. Click Scan builder websites, or paste a builder’s offer page.'}</td></tr>`}
      </tbody></table></div>`;}
  function brOfferForm(){const e=A.brEdit;if(!e)return '';const o=e==='new'?{}:brData().offers.find(x=>x.id===e)||{},v=k=>esc(o[k]??''),builders=[...new Set(brData().sources.map(s=>s.builder))].sort();
    const inp=(k,label,attrs='')=>`<label>${label}<input name="${k}" value="${v(k)}" ${attrs}></label>`,rate=(k,label)=>inp(k,label,'type="number" min="0" max="20" step="0.001" inputmode="decimal"'),date=(k,label)=>inp(k,label,'type="date"');
    const sel=(k,label,list)=>`<label>${label}<select name="${k}"><option value="">—</option>${list.map(x=>`<option ${String(o[k]??'')===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label>`;
    return `<form class="crm-panel ch-form" id="brOfferForm"><header><h3>${e==='new'?'Add a builder rate offer':'Edit offer'}</h3><button type="button" class="adm-link" data-action="br-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      <label>Builder<input name="builder" list="brBuilders" required maxlength="120" value="${v('builder')}"></label><datalist id="brBuilders">${builders.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>${inp('lender','Preferred Lender','maxlength="120"')}
      <label class="wide">Offer<input name="title" maxlength="200" value="${v('title')}" placeholder="e.g. 3.99% year 1, then 4.99% (5.081% APR)"></label>
      ${sel('program','Program',['Conventional','FHA','VA','USDA','Jumbo','Any'])}${inp('term','Term','maxlength="40" placeholder="30-yr fixed, 5/1 ARM"')}${sel('rateType','Rate Type',['Fixed','ARM','Buydown'])}${inp('buydown','Buydown','maxlength="20" placeholder="2-1, 1-0"')}
      ${rate('rate','Rate (life of loan, %)')}${rate('year1Rate','Year 1 Rate (buydown, %)')}${rate('apr','APR (%)')}${inp('closingCredit','Closing Cost Credit','maxlength="200"')}
      ${date('effectiveDate','Starts')}${date('endDate','Ends (sign by)')}${date('closeBy','Close By')}${inp('homeType','Homes','maxlength="120" placeholder="Move-in ready, select homes"')}
      <label class="wide">Communities<input name="communities" maxlength="400" value="${v('communities')}"></label><label class="wide">Conditions<input name="conditions" maxlength="600" value="${v('conditions')}"></label>
      <label class="wide">Source Page<input name="sourceUrl" type="url" maxlength="500" value="${v('sourceUrl')}" placeholder="https://…"></label><label class="wide">Notes<input name="notes" maxlength="600" value="${v('notes')}"></label>
      </div><div class="crm-form-foot">${e!=='new'?`<button type="button" class="adm-link danger" data-action="br-del" data-id="${esc(e)}">Delete offer</button>`:''}<button class="adm-mini">${e==='new'?'Add offer':'Save changes'}</button></div></form>`;}
  function brPastePanel(){if(!A.brPaste)return '';const builders=[...new Set(brData().sources.map(s=>s.builder))].sort();
    return `<form class="crm-panel ch-form" id="brPasteForm"><header><h3>Read a builder’s offer page</h3><button type="button" class="adm-link" data-action="br-paste">Close</button></header>
      <p class="adm-muted">For a page the scan cannot open: open the builder’s offer page, select all the text (Ctrl+A), copy it and paste it here. AI pulls out the rate offers; they arrive as New for you to verify.</p>
      <div class="crm-grid ch-grid"><label>Builder<select name="builder" required><option value="">Choose…</option>${builders.map(b=>`<option ${A.brPasteBuilder===b?'selected':''}>${esc(b)}</option>`).join('')}</select></label><label class="wide">Page Address (optional)<input name="url" type="url" maxlength="500" placeholder="https://…"></label>
      <label class="wide">Page Text<textarea name="text" rows="8" maxlength="60000" required placeholder="Paste the page text here"></textarea></label></div><div class="crm-form-foot"><button class="adm-mini">Find offers</button></div></form>`;}
  function brSourcesPanel(){if(!A.brSrc)return '';const D=brData(),e=A.brSrcEdit,cur=e&&e!=='new'?D.sources.find(s=>s.id===e):null;
    const form=e?`<form class="br-src-form" id="brSourceForm"><input name="builder" required maxlength="120" placeholder="Builder" value="${esc(cur?cur.builder:'')}"><input name="lender" maxlength="120" placeholder="Preferred lender" value="${esc(cur?cur.lender:'')}"><input name="url" type="url" maxlength="500" placeholder="https://… page with Las Vegas offers" value="${esc(cur?cur.url:'')}"><label class="pc-all"><input type="checkbox" name="active" ${!cur||cur.active?'checked':''}> Scan it</label><button class="adm-mini">${cur?'Save':'Add builder'}</button><button type="button" class="adm-link" data-action="br-src-cancel">Cancel</button>${cur?`<button type="button" class="adm-link danger" data-action="br-src-del" data-id="${esc(cur.id)}">Remove</button>`:''}</form>`:'';
    return `<section class="crm-panel"><header><h3>Builder pages scanned</h3><span><button type="button" class="adm-mini ghost" data-action="br-src-edit" data-id="new">+ Add builder</button> <button type="button" class="adm-link" data-action="br-sources">Close</button></span></header>${form}
      <div class="adm-table-wrap"><table class="adm-table br-src-table"><thead><tr><th>Builder</th><th>Preferred Lender</th><th>Page</th><th>Scan</th><th>Last Scan</th><th>Result</th><th></th></tr></thead><tbody>
      ${D.sources.map(s=>`<tr class="${s.active?'':'br-ended'}"><td><b>${esc(s.builder)}</b></td><td>${esc(s.lender||'—')}</td><td class="br-url">${s.url?`<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url.replace(/^https?:\/\/(www\.)?/,''))}</a>`:'—'}</td><td>${s.active?'Yes':'<span class="adm-muted">Off</span>'}</td>
        <td class="cl-nowrap">${s.lastScanAt?esc(new Date(s.lastScanAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})):'<span class="adm-muted">Never</span>'}</td>
        <td class="cp-note">${s.lastStatus==='Error'?`<span class="late">${esc(s.lastError||'Error')}</span>`:esc(s.lastStatus?`${s.lastStatus}${s.lastFound?` (${s.lastFound})`:''}`:'—')}</td>
        <td class="adm-edit-col cl-nowrap"><button type="button" class="adm-mini ghost" data-action="br-scan" data-id="${esc(s.id)}" ${s.url?'':'disabled'}>Scan</button> <button type="button" class="adm-link" data-action="br-paste-for" data-b="${esc(s.builder)}">Paste text</button> <button type="button" class="adm-link" data-action="br-src-edit" data-id="${esc(s.id)}">Edit</button></td></tr>`).join('')}
      </tbody></table></div><p class="adm-muted ch-note">Use the builder’s page that lists its Las Vegas offers or special financing. The scan also follows up to 4 promotion links on that page. Some builder sites block automated visits: for those, use Paste text.</p></section>`;}
  function admBuilderRates(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Builder Rate Offers are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const D=brData(),builders=[...new Set(D.offers.map(o=>o.builder))].sort(),progs=[...new Set(D.offers.map(o=>o.program).filter(Boolean))].sort();
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}">${list.map(([v,l])=>`<option value="${esc(v)}" ${String(A[name]||'')===String(v)?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
    const S=A.brScan;
    return `<p class="adm-muted pc-src">One place for the mortgage rates Las Vegas builders offer through their preferred lenders. The scan reads each builder’s page${D.aiAvailable?' with AI':' (AI is not available on this site, so use Add offer)'}; every offer arrives as <b>New</b> until you verify it against the builder. Only verified offers will be shown to visitors, once a public page is added. Offers past their end date become Expired.</p>
      ${S?`<section class="crm-panel rf-banner"><p>${S.running?'<b>Scanning builder websites…</b> This can take a minute or two.':`<b>Scan finished:</b> ${S.results.reduce((t,r)=>t+r.added,0)} new offer${S.results.reduce((t,r)=>t+r.added,0)===1?'':'s'}, ${S.results.reduce((t,r)=>t+r.seen,0)} already known, ${S.results.filter(r=>r.error).length} page${S.results.filter(r=>r.error).length===1?'':'s'} could not be read${S.results.some(r=>r.error)?` (${esc(S.results.filter(r=>r.error).map(r=>r.builder).join(', '))}: use Paste text)`:''}.`}</p>${S.running?'':'<div><button type="button" class="adm-link" data-action="br-scan-close">Dismiss</button></div>'}</section>`:''}
      <div class="crm-top"><form class="adm-filters crm-filters" id="brFilters" onsubmit="return false"><label class="adm-search"><input name="brQ" value="${esc(A.brQ||'')}" placeholder="Search builder, lender, offer, conditions…" aria-label="Search builder offers"></label>
        ${sel('brSt','Status',[['open','New and verified'],['New','New (to verify)'],['Verified','Verified'],['Expired','Expired'],['Rejected','Rejected'],['all','All offers']])}${sel('brBuilder','Builder',[['','Every builder'],...builders.map(b=>[b,b])])}${sel('brProg','Program',[['','Any program'],...progs.map(p=>[p,p])])}</form>
        <div class="crm-top-actions"><button type="button" class="adm-mini" data-action="br-scan" ${S&&S.running?'disabled':''}>Scan builder websites</button><button type="button" class="adm-mini ghost" data-action="br-paste">Paste page text</button><button type="button" class="adm-mini ghost" data-action="br-edit" data-id="new">+ Add offer</button><button type="button" class="adm-mini ghost" data-action="br-sources">Builder pages (${D.sources.length})</button><button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="builder_rate_offers">Export CSV</button></div></div>
      ${brSourcesPanel()}${brPastePanel()}${brOfferForm()}<div id="brResults">${brRows()}</div>`;}
  async function brDo(action,t){const id=t.dataset.id,api=(a,p)=>MockAPI.builderRates(a,p);
    if(action==='br-filter'){if(t.dataset.st==='sources'){A.brSrc=!A.brSrc;paint();return true;}A.brSt=A.brSt===t.dataset.st?'open':t.dataset.st;paint();return true;}
    if(action==='br-sources'){A.brSrc=!A.brSrc;A.brSrcEdit=null;paint();return true;}
    if(action==='br-paste'){A.brPaste=!A.brPaste;A.brPasteBuilder='';paint();if(A.brPaste)$('#brPasteForm [name=builder]')?.focus();return true;}
    if(action==='br-paste-for'){A.brPaste=true;A.brPasteBuilder=t.dataset.b;paint();$('#brPasteForm [name=text]')?.focus();return true;}
    if(action==='br-edit'){A.brEdit=id;paint();setTimeout(()=>$('#brOfferForm')?.scrollIntoView({block:'start',behavior:'smooth'}),0);return true;}
    if(action==='br-cancel'){A.brEdit=null;paint();return true;}
    if(action==='br-scan-close'){A.brScan=null;paint();return true;}
    if(action==='br-src-edit'){A.brSrc=true;A.brSrcEdit=id;paint();$('#brSourceForm [name=builder]')?.focus();return true;}
    if(action==='br-src-cancel'){A.brSrcEdit=null;paint();return true;}
    if(action==='br-scan'){if(!id&&!confirm('Read every builder’s page now and add any new rate offers? This can take a minute or two.'))return true;A.brScan={running:true,results:[]};paint();
      const res=await api('scan',id?{id}:{});A.brScan=res&&res.ok?{results:res.results}:null;paint();if(!res||res.ok===false)feedback(res&&res.error||'The scan did not finish.');return true;}
    if(action==='br-status'){const res=await api('offer.status',{id,status:t.dataset.st});paint();feedback(res&&res.ok===false?res.error:t.dataset.st==='Verified'?'Offer verified.':'Offer rejected.');return true;}
    if(action==='br-del'){if(!confirm('Delete this offer? It may be found again by the next scan; Reject keeps it out.'))return true;const res=await api('offer.delete',{id});A.brEdit=null;paint();feedback(res&&res.ok===false?res.error:'Offer deleted.');return true;}
    if(action==='br-src-del'){if(!confirm('Stop scanning this builder and remove it from the list? Its offers are kept.'))return true;const res=await api('source.delete',{id});A.brSrcEdit=null;paint();feedback(res&&res.ok===false?res.error:'Builder removed.');return true;}
    return false;}
  async function brSubmit(f){const d=Object.fromEntries(new FormData(f)),api=(a,p)=>MockAPI.builderRates(a,p);
    if(f.id==='brOfferForm'){const res=await api('offer.save',{id:A.brEdit!=='new'?A.brEdit:'',builder:d.builder,lender:d.lender,title:d.title,program:d.program,term:d.term,rate_type:d.rateType,buydown:d.buydown,rate:d.rate,year1_rate:d.year1Rate,apr:d.apr,closing_credit:d.closingCredit,effective_date:d.effectiveDate,end_date:d.endDate,close_by:d.closeBy,home_type:d.homeType,communities:d.communities,conditions:d.conditions,source_url:d.sourceUrl,notes:d.notes});
      if(!res||res.ok===false){feedback(res&&res.error||'Not saved.');return;}A.brEdit=null;paint();feedback('Offer saved.');return;}
    if(f.id==='brPasteForm'){const btn=$('button.adm-mini',f);btn.disabled=true;btn.textContent='Reading…';const res=await api('extract',d);
      if(!res||res.ok===false){btn.disabled=false;btn.textContent='Find offers';feedback(res&&res.error||'Could not read that text.');return;}A.brPaste=false;paint();feedback(`${res.found} offer${res.found===1?'':'s'} found: ${res.added} new, ${res.seen} already on the list.`);return;}
    if(f.id==='brSourceForm'){const res=await api('source.save',{id:A.brSrcEdit!=='new'?A.brSrcEdit:'',builder:d.builder,lender:d.lender,url:d.url,active:!!d.active});if(!res||res.ok===false){feedback(res&&res.error||'Not saved.');return;}A.brSrcEdit=null;paint();feedback('Builder saved.');}}
  function brInput(e){const el=e.target,f=el.closest&&el.closest('#brFilters');if(!f||!el.name)return false;A[el.name]=el.value;const r=$('#brResults');if(r)r.innerHTML=brRows();return true;}
  /* ======================= Admin → Builder Quick Move-in Homes (Dec 22, 2026) =======================
     New homes builders have built or are building now, from two places: the MLS (new construction in the listing cache)
     and each builder's website (read by the scan, or pasted). Loaded when the page opens (qmi.list), not on every page load. */
  const QM={data:null,loading:false,error:''};
  async function qmLoad(){if(QM.loading)return;QM.loading=true;QM.error='';try{const res=await MockAPI.qmiAction('list',{});if(res&&res.ok)QM.data=res;else QM.error=res&&res.error||'The list could not be loaded.';}catch(err){QM.error=String(err&&err.message||err);}QM.loading=false;if(state.route==='admin'&&A.tab==='qmi')paint();}
  const qmBaths=b=>b==null?'':String(Math.round(b*10)/10);
  /* One list: builder-site homes (with the MLS match folded in) and MLS homes no builder page has. */
  function qmItems(){const D=QM.data;if(!D)return [];const mlsBy=new Map(D.mls.map(m=>[m.key,m])),used=new Set();
    const site=D.homes.filter(h=>(A.qmHidden?h.hidden:!h.hidden)&&(A.qmGone||h.status!=='Gone')).map(h=>{const m=h.mlsKey?mlsBy.get(h.mlsKey):null;if(m)used.add(m.key);
      return {kind:'site',id:h.id,builder:h.builder,community:h.community||(m&&m.community)||'',address:h.address||(h.homesite?'Homesite '+h.homesite:''),city:h.city||(m&&m.city)||'',plan:h.plan||(m&&m.plan)||'',
        beds:h.beds??(m&&m.beds),baths:h.baths??(m&&m.baths),sqft:h.sqft||(m&&m.sqft)||null,price:h.price||(m&&m.price)||null,wasPrice:h.wasPrice,ready:h.ready||(m&&m.condition)||'',incentive:h.incentive,
        url:h.url,mlsKey:m?m.key:'',mlsNumber:m?m.mls:'',photo:m?m.photo:'',status:h.status,hidden:h.hidden,foundBy:h.foundBy,lastSeen:h.lastSeen,dom:m?m.dom:null};});
    const mls=A.qmHidden?[]:D.mls.filter(m=>!used.has(m.key)).map(m=>({kind:'mls',id:m.key,builder:m.builder||'Builder not named',community:m.community,address:m.address,city:m.city,plan:m.plan,beds:m.beds,baths:m.baths,
      sqft:m.sqft,price:m.price,ready:m.condition||(m.status==='Coming Soon'?'Coming soon':''),url:'',mlsKey:m.key,mlsNumber:m.mls,photo:m.photo,status:'Available',dom:m.dom}));
    return [...site,...mls];}
  function qmFiltered(){const q=String(A.qmQ||'').toLowerCase().trim(),min=Number(A.qmMin)||0,max=Number(A.qmMax)||0,beds=Number(A.qmBeds)||0;
    const ls=qmItems().filter(h=>(!A.qmBuilder||h.builder===A.qmBuilder)&&(!A.qmCity||h.city===A.qmCity)&&(!beds||(h.beds||0)>=beds)&&(!min||(h.price||0)>=min)&&(!max||(h.price&&h.price<=max))
      &&(!A.qmSrc||(A.qmSrc==='mls'?!!h.mlsKey:A.qmSrc==='site'?h.kind==='site':A.qmSrc==='siteonly'?h.kind==='site'&&!h.mlsKey:true))&&(!A.qmReady||(/move-?in ready|ready now|complete|^new construction$/i.test(h.ready)))
      &&(!q||[h.builder,h.community,h.address,h.city,h.plan,h.mlsNumber,h.incentive].join(' ').toLowerCase().includes(q)));
    const s=A.qmSort||'price-asc',by={'price-asc':(a,b)=>(a.price||9e9)-(b.price||9e9),'price-desc':(a,b)=>(b.price||0)-(a.price||0),'sqft':(a,b)=>(b.sqft||0)-(a.sqft||0),'ppsf':(a,b)=>((a.price&&a.sqft?a.price/a.sqft:9e9)-(b.price&&b.sqft?b.price/b.sqft:9e9)),
      'builder':(a,b)=>a.builder.localeCompare(b.builder)||(a.price||0)-(b.price||0),'new':(a,b)=>String(b.lastSeen||'').localeCompare(String(a.lastSeen||''))||(a.dom??999)-(b.dom??999)}[s];
    return ls.sort(by);}
  function qmCard(h){const tags=[h.mlsNumber?`<span class="qm-tag mls">MLS #${esc(h.mlsNumber)}</span>`:'',h.kind==='site'?`<span class="qm-tag site">${h.foundBy==='Manual'?'Added by hand':'Builder site'}</span>`:'',h.status==='Gone'?'<span class="qm-tag gone">Gone</span>':'',h.hidden?'<span class="qm-tag gone">Hidden</span>':''].join('');
    const facts=[h.beds!=null?h.beds+' bd':'',h.baths!=null?qmBaths(h.baths)+' ba':'',h.sqft?Number(h.sqft).toLocaleString()+' sq ft':'',h.price&&h.sqft?'$'+Math.round(h.price/h.sqft)+'/sq ft':''].filter(Boolean).join(' · ');
    return `<article class="qm-card${h.status==='Gone'?' is-gone':''}"><div class="qm-photo">${h.photo?`<img src="${esc(h.photo)}" alt="" loading="lazy">`:`<span>${esc((h.builder||'?').slice(0,1))}</span>`}${h.ready?`<b class="qm-ready">${esc(h.ready)}</b>`:''}</div>
      <div class="qm-body"><div class="qm-price">${h.price?usd(h.price):'<span class="adm-muted">Price not shown</span>'}${h.wasPrice?` <s>${usd(h.wasPrice)}</s>`:''}</div>
      <h4>${h.mlsKey?`<button type="button" class="qm-addr" data-action="pc-open" data-key="${esc(h.mlsKey)}" data-mls="${esc(h.mlsNumber||'')}">${esc(h.address||'Address not shown')}</button>`:esc(h.address||'Address not shown')}</h4>
      <p class="qm-where">${esc([h.city,h.community].filter(Boolean).join(' · '))}</p><p class="qm-builder"><b>${esc(h.builder)}</b>${h.plan?' · '+esc(h.plan):''}</p>${facts?`<p class="qm-facts">${esc(facts)}</p>`:''}
      ${h.incentive?`<p class="qm-inc">${esc(h.incentive)}</p>`:''}<div class="qm-tags">${tags}</div>
      <div class="qm-acts">${h.mlsKey?`<button type="button" class="adm-mini" data-action="pc-open" data-key="${esc(h.mlsKey)}" data-mls="${esc(h.mlsNumber||'')}">Listing</button>`:''}${h.url?`<a class="adm-mini ghost" href="${esc(h.url)}" target="_blank" rel="noopener">Builder page</a>`:''}
        ${h.kind==='site'?`<button type="button" class="adm-link" data-action="qm-hide" data-id="${esc(h.id)}" data-v="${h.hidden?'0':'1'}">${h.hidden?'Show':'Hide'}</button>${h.status==='Gone'?`<button type="button" class="adm-link" data-action="qm-status" data-id="${esc(h.id)}" data-st="Available">Still available</button>`:`<button type="button" class="adm-link" data-action="qm-status" data-id="${esc(h.id)}" data-st="Gone">Sold / gone</button>`}<button type="button" class="adm-link" data-action="qm-edit" data-id="${esc(h.id)}">Edit</button>`:''}</div></div></article>`;}
  function qmTable(ls){return `<div class="adm-table-wrap"><table class="adm-table qm-table"><thead><tr><th>Builder</th><th>Community</th><th>Address</th><th>City</th><th>Plan</th><th>Beds</th><th>Baths</th><th>Sq Ft</th><th>Price</th><th>$/Sq Ft</th><th>Ready</th><th>Source</th><th></th></tr></thead><tbody>
    ${ls.map(h=>`<tr class="${h.status==='Gone'?'br-ended':''}"><td><b>${esc(h.builder)}</b></td><td>${esc(h.community||'—')}</td><td>${h.mlsKey?`<button type="button" class="adm-link" data-action="pc-open" data-key="${esc(h.mlsKey)}" data-mls="${esc(h.mlsNumber||'')}">${esc(h.address||'—')}</button>`:esc(h.address||'—')}</td><td>${esc(h.city||'—')}</td><td>${esc(h.plan||'—')}</td>
      <td>${h.beds??'—'}</td><td>${h.baths!=null?qmBaths(h.baths):'—'}</td><td data-sort="${h.sqft||0}">${h.sqft?Number(h.sqft).toLocaleString():'—'}</td><td data-sort="${h.price||0}">${h.price?usd(h.price):'—'}${h.wasPrice?` <s class="adm-muted">${usd(h.wasPrice)}</s>`:''}</td><td>${h.price&&h.sqft?'$'+Math.round(h.price/h.sqft):'—'}</td>
      <td>${esc(h.ready||'—')}</td><td class="cl-nowrap">${h.mlsNumber?'MLS #'+esc(h.mlsNumber):''}${h.mlsNumber&&h.kind==='site'?' + ':''}${h.kind==='site'?'Builder site':''}</td>
      <td class="adm-edit-col cl-nowrap">${h.url?`<a class="adm-link" href="${esc(h.url)}" target="_blank" rel="noopener">Builder page</a> `:''}${h.kind==='site'?`<button type="button" class="adm-link" data-action="qm-edit" data-id="${esc(h.id)}">Edit</button>`:''}</td></tr>`).join('')||'<tr><td colspan="13" class="adm-empty">No homes match these filters.</td></tr>'}</tbody></table></div>`;}
  function qmResults(){const ls=qmFiltered(),n=ls.length,avg=ls.filter(h=>h.price).length?Math.round(ls.filter(h=>h.price).reduce((t,h)=>t+h.price,0)/ls.filter(h=>h.price).length):0;
    return `<p class="adm-muted qm-count"><b>${n}</b> home${n===1?'':'s'}${avg?` · average ${usd(avg)}`:''}</p>${A.qmView==='table'?qmTable(ls):`<div class="qm-grid">${ls.slice(0,A.qmMore||60).map(qmCard).join('')||'<p class="crm-empty">No homes match these filters.</p>'}</div>${ls.length>(A.qmMore||60)?`<p class="qm-more"><button type="button" class="adm-mini ghost" data-action="qm-more">Show more (${ls.length-(A.qmMore||60)} left)</button></p>`:''}`}`;}
  function qmHomeForm(){const e=A.qmEdit;if(!e)return '';const D=QM.data||{homes:[],sources:[]},o=e==='new'?{}:D.homes.find(x=>x.id===e)||{},v=k=>esc(o[k]??''),builders=[...new Set(D.sources.map(s=>s.builder))].sort();
    const inp=(k,label,attrs='')=>`<label>${label}<input name="${k}" value="${v(k)}" ${attrs}></label>`,n=(k,label,step='1')=>inp(k,label,`type="number" min="0" step="${step}" inputmode="decimal"`);
    return `<form class="crm-panel ch-form" id="qmHomeForm"><header><h3>${e==='new'?'Add a quick move-in home':'Edit home'}</h3><button type="button" class="adm-link" data-action="qm-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      <label>Builder<input name="builder" list="qmBuilders" required maxlength="120" value="${v('builder')}"></label><datalist id="qmBuilders">${builders.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>${inp('community','Community','maxlength="160"')}
      ${inp('address','Address','maxlength="160" placeholder="1234 Example St"')}${inp('city','City','maxlength="60" placeholder="Las Vegas"')}${inp('zip','ZIP','maxlength="5" inputmode="numeric"')}${inp('homesite','Homesite','maxlength="30"')}${inp('plan','Plan','maxlength="120"')}
      ${n('beds','Beds')}${n('baths','Baths','0.5')}${n('sqft','Sq Ft')}${n('stories','Stories')}${n('garage','Garage')}${n('price','Price')}${n('wasPrice','Was Price')}${inp('ready','Ready','maxlength="60" placeholder="Move-in ready, Ready Mar 2027"')}
      <label class="wide">Incentive<input name="incentive" maxlength="300" value="${v('incentive')}"></label><label class="wide">Builder Page<input name="url" type="url" maxlength="500" value="${v('url')}" placeholder="https://…"></label><label class="wide">Notes<input name="notes" maxlength="600" value="${v('notes')}"></label>
      </div><div class="crm-form-foot">${e!=='new'?`<button type="button" class="adm-link danger" data-action="qm-del" data-id="${esc(e)}">Delete home</button>`:''}<button class="adm-mini">${e==='new'?'Add home':'Save changes'}</button></div></form>`;}
  function qmPastePanel(){if(!A.qmPaste)return '';const builders=[...new Set(((QM.data||{}).sources||[]).map(s=>s.builder))].sort();
    return `<form class="crm-panel ch-form" id="qmPasteForm"><header><h3>Read a builder’s quick move-in page</h3><button type="button" class="adm-link" data-action="qm-paste">Close</button></header>
      <p class="adm-muted">For a page the scan cannot read: open the builder’s quick move-in (move-in ready) page in your browser, let the homes load, select all the text (Ctrl+A or ⌘A), copy it and paste it here. AI lists the homes and adds them.</p>
      <div class="crm-grid ch-grid"><label>Builder<select name="builder" required><option value="">Choose…</option>${builders.map(b=>`<option ${A.qmPasteBuilder===b?'selected':''}>${esc(b)}</option>`).join('')}</select></label><label class="wide">Page Address (optional)<input name="url" type="url" maxlength="500" placeholder="https://…"></label>
      <label class="wide">Page Text<textarea name="text" rows="8" maxlength="80000" required placeholder="Paste the page text here"></textarea></label></div><div class="crm-form-foot"><button class="adm-mini">Find homes</button></div></form>`;}
  function qmSourcesPanel(){if(!A.qmSrcOpen)return '';const D=QM.data||{sources:[]},e=A.qmSrcEdit,cur=e&&e!=='new'?D.sources.find(s=>s.id===e):null;
    const form=e?`<form class="br-src-form" id="qmSourceForm"><input name="builder" required maxlength="120" placeholder="Builder" value="${esc(cur?cur.builder:'')}"><input name="url" type="url" maxlength="500" placeholder="https://… the builder’s Las Vegas page" value="${esc(cur?cur.url:'')}"><label class="pc-all"><input type="checkbox" name="active" ${!cur||cur.active?'checked':''}> Scan it</label><button class="adm-mini">${cur?'Save':'Add builder'}</button><button type="button" class="adm-link" data-action="qm-src-cancel">Cancel</button>${cur?`<button type="button" class="adm-link danger" data-action="qm-src-del" data-id="${esc(cur.id)}">Remove</button>`:''}</form>`:'';
    return `<section class="crm-panel"><header><h3>Builder websites scanned</h3><span><button type="button" class="adm-mini ghost" data-action="qm-src-edit" data-id="new">+ Add builder</button> <button type="button" class="adm-link" data-action="qm-sources">Close</button></span></header>${form}
      <div class="adm-table-wrap"><table class="adm-table br-src-table"><thead><tr><th>Builder</th><th>Page</th><th>Scan</th><th>Last Scan</th><th>Result</th><th></th></tr></thead><tbody>
      ${D.sources.map(s=>`<tr class="${s.active?'':'br-ended'}"><td><b>${esc(s.builder)}</b></td><td class="br-url">${s.url?`<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url.replace(/^https?:\/\/(www\.)?/,''))}</a>`:'—'}</td><td>${s.active?'Yes':'<span class="adm-muted">Off</span>'}</td>
        <td class="cl-nowrap">${s.lastScanAt?esc(new Date(s.lastScanAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})):'<span class="adm-muted">Never</span>'}</td>
        <td class="cp-note">${s.queued?'<span class="adm-muted">Waiting to scan…</span> ':''}${s.lastStatus==='Error'?`<span class="late">${esc(s.lastError||'Error')}</span>`:esc(s.lastStatus?`${s.lastStatus}${s.lastFound?` (${s.lastFound})`:''}`:'—')}</td>
        <td class="adm-edit-col cl-nowrap"><button type="button" class="adm-mini ghost" data-action="qm-scan" data-id="${esc(s.id)}" ${s.url?'':'disabled'}>Scan</button> <button type="button" class="adm-link" data-action="qm-paste-for" data-b="${esc(s.builder)}">Paste text</button> <button type="button" class="adm-link" data-action="qm-src-edit" data-id="${esc(s.id)}">Edit</button></td></tr>`).join('')}
      </tbody></table></div><p class="adm-muted ch-note">Use the builder’s Las Vegas page. The scan also opens up to 8 quick move-in, move-in ready and homesite pages linked from it. ${(QM.data||{}).browser?'Pages that load their homes with JavaScript are opened in Cloudflare’s browser (up to 5 pages per builder). If a builder still shows no homes, its site blocks automated visits: use Paste text.':'Many builder sites load their homes with JavaScript or block automated visits: for those, use Paste text.'} Scan runs one builder now; <b>Scan builder websites</b> queues them all (2 every 15 minutes).</p></section>`;}
  function admQmi(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Builder Quick Move-in Homes are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    if(!QM.data){if(!QM.loading&&!QM.error)setTimeout(qmLoad,0);return QM.error?`<p class="crm-empty big">${esc(QM.error)} <button type="button" class="adm-mini" data-action="qm-reload">Try again</button></p>`:'<p class="crm-empty big">Loading quick move-in homes…</p>';}
    const D=QM.data,all=qmItems(),count=new Map();all.forEach(h=>count.set(h.builder,(count.get(h.builder)||0)+1));
    const builders=[...count.keys()].sort((a,b)=>count.get(b)-count.get(a)||a.localeCompare(b)),cities=[...new Set(all.map(h=>h.city).filter(Boolean))].sort();
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}">${list.map(([v,l])=>`<option value="${esc(v)}" ${String(A[name]||'')===String(v)?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
    const S=A.qmScan,siteN=D.homes.filter(h=>h.status!=='Gone'&&!h.hidden).length;
    return `<p class="adm-muted pc-src">Quick move-in homes from Las Vegas builders, in one place: <b>${D.mls.length}</b> new-construction home${D.mls.length===1?'':'s'} for sale on the MLS${D.mlsPulledAt?` (listing cache ${esc(new Date(D.mlsPulledAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))})`:''} and <b>${siteN}</b> from builder websites${D.aiAvailable?'':' (AI is not available on this site, so add homes by hand)'}. A home on both shows once. Builder-site homes are checked again by each scan; ones no longer listed become Gone. Admins only.</p>
      ${S?`<section class="crm-panel rf-banner"><p>${S.queued!=null?`<b>${S.queued} builder${S.queued===1?'':'s'} queued.</b> The site scans 2 builders every 15 minutes, opening pages that need it in a browser, so all of them are done in about ${(m=>m>=90?Math.round(m/30)/2+' hours':m+' minutes')(Math.max(15,Math.ceil(S.queued/2)*15))}. Click Refresh later to see the homes; <b>Builder websites</b> shows each builder’s result.`:S.running?'<b>Scanning this builder…</b> This can take a minute or two.':`<b>Scan finished:</b> ${S.results.reduce((t,r)=>t+r.added,0)} new home${S.results.reduce((t,r)=>t+r.added,0)===1?'':'s'}, ${S.results.reduce((t,r)=>t+r.seen,0)} still listed, ${S.results.reduce((t,r)=>t+(r.gone||0),0)} gone${S.results.some(r=>r.error||!r.found)?`. No homes read from: ${esc(S.results.filter(r=>r.error||!r.found).map(r=>r.builder).join(', '))} (use Paste text)`:''}.`}</p>${S.running?'':'<div><button type="button" class="adm-link" data-action="qm-scan-close">Dismiss</button></div>'}</section>`:''}
      <div class="qm-builders">${builders.map(b=>`<button type="button" class="qm-chip ${A.qmBuilder===b?'on':''}" data-action="qm-builder" data-b="${esc(b)}">${esc(b)} <b>${count.get(b)}</b></button>`).join('')}</div>
      <div class="crm-top"><form class="adm-filters crm-filters" id="qmFilters" onsubmit="return false"><label class="adm-search"><input name="qmQ" value="${esc(A.qmQ||'')}" placeholder="Search builder, community, address, plan, MLS #…" aria-label="Search quick move-in homes"></label>
        ${sel('qmBuilder','Builder',[['','Every builder'],...builders.map(b=>[b,`${b} (${count.get(b)})`])])}${sel('qmCity','City',[['','Every city'],...cities.map(c=>[c,c])])}${sel('qmBeds','Beds',[['','Any beds'],['2','2+ beds'],['3','3+ beds'],['4','4+ beds'],['5','5+ beds']])}
        <input name="qmMin" type="number" min="0" step="10000" inputmode="numeric" placeholder="Min price" aria-label="Minimum price" value="${esc(A.qmMin||'')}"><input name="qmMax" type="number" min="0" step="10000" inputmode="numeric" placeholder="Max price" aria-label="Maximum price" value="${esc(A.qmMax||'')}">
        ${sel('qmSrc','Source',[['','MLS and builder sites'],['mls','On the MLS'],['site','From builder sites'],['siteonly','Builder site only (not on MLS)']])}${sel('qmSort','Sort',[['price-asc','Price, low to high'],['price-desc','Price, high to low'],['ppsf','Lowest $ per sq ft'],['sqft','Largest'],['builder','Builder'],['new','Newest']])}
        <label class="pc-all"><input type="checkbox" name="qmReady" ${A.qmReady?'checked':''}> Move-in ready only</label><label class="pc-all"><input type="checkbox" name="qmGone" ${A.qmGone?'checked':''}> Include gone</label><label class="pc-all"><input type="checkbox" name="qmHidden" ${A.qmHidden?'checked':''}> Hidden only</label></form>
        <div class="crm-top-actions"><button type="button" class="adm-mini" data-action="qm-scan" ${S&&S.running?'disabled':''}>Scan builder websites</button><button type="button" class="adm-mini ghost" data-action="qm-paste">Paste page text</button><button type="button" class="adm-mini ghost" data-action="qm-edit" data-id="new">+ Add home</button><button type="button" class="adm-mini ghost" data-action="qm-sources">Builder websites (${D.sources.length})</button>
          <button type="button" class="adm-mini ghost" data-action="qm-view">${A.qmView==='table'?'Cards':'Table'}</button><button type="button" class="adm-mini ghost" data-action="qm-copy">Copy list</button><button type="button" class="adm-mini ghost" data-action="qm-csv">Export CSV</button><button type="button" class="adm-link" data-action="qm-reload">Refresh</button></div></div>
      ${qmSourcesPanel()}${qmPastePanel()}${qmHomeForm()}<div id="qmResults">${qmResults()}</div>`;}
  const qmLine=h=>`${h.address||'—'}${h.city?', '+h.city:''} · ${h.builder}${h.community?' – '+h.community:''}${h.plan?' ('+h.plan+')':''} · ${[h.beds!=null?h.beds+' bd':'',h.baths!=null?qmBaths(h.baths)+' ba':'',h.sqft?Number(h.sqft).toLocaleString()+' sq ft':''].filter(Boolean).join(' / ')} · ${h.price?usd(h.price):'price n/a'}${h.ready?' · '+h.ready:''}${h.mlsNumber?' · MLS #'+h.mlsNumber:''}`;
  async function qmDo(action,t){const id=t.dataset.id,api=(a,p)=>MockAPI.qmiAction(a,p);
    if(action==='qm-reload'){QM.data=null;QM.error='';paint();return true;}
    if(action==='qm-builder'){A.qmBuilder=A.qmBuilder===t.dataset.b?'':t.dataset.b;A.qmMore=0;paint();return true;}
    if(action==='qm-view'){A.qmView=A.qmView==='table'?'cards':'table';paint();return true;}
    if(action==='qm-more'){A.qmMore=(A.qmMore||60)+60;const r=$('#qmResults');if(r)r.innerHTML=qmResults();return true;}
    if(action==='qm-sources'){A.qmSrcOpen=!A.qmSrcOpen;A.qmSrcEdit=null;paint();return true;}
    if(action==='qm-paste'){A.qmPaste=!A.qmPaste;A.qmPasteBuilder='';paint();if(A.qmPaste)$('#qmPasteForm [name=builder]')?.focus();return true;}
    if(action==='qm-paste-for'){A.qmPaste=true;A.qmPasteBuilder=t.dataset.b;paint();$('#qmPasteForm [name=text]')?.focus();return true;}
    if(action==='qm-edit'){A.qmEdit=id;paint();setTimeout(()=>$('#qmHomeForm')?.scrollIntoView({block:'start',behavior:'smooth'}),0);return true;}
    if(action==='qm-cancel'){A.qmEdit=null;paint();return true;}
    if(action==='qm-scan-close'){A.qmScan=null;paint();return true;}
    if(action==='qm-src-edit'){A.qmSrcOpen=true;A.qmSrcEdit=id;paint();$('#qmSourceForm [name=builder]')?.focus();return true;}
    if(action==='qm-src-cancel'){A.qmSrcEdit=null;paint();return true;}
    if(action==='qm-copy'){const ls=qmFiltered(),txt=`Quick move-in homes (${ls.length})\n`+ls.map(qmLine).join('\n');try{await navigator.clipboard.writeText(txt);feedback(`${ls.length} home${ls.length===1?'':'s'} copied.`);}catch{feedback('Could not copy. Use Export CSV instead.');}return true;}
    if(action==='qm-csv'){const ls=qmFiltered(),q=v=>`"${String(v??'').replace(/"/g,'""')}"`,rows=[['Builder','Community','Address','City','Plan','Beds','Baths','Sq Ft','Price','Was Price','$/Sq Ft','Ready','Incentive','MLS #','Source','Builder Page'],
        ...ls.map(h=>[h.builder,h.community,h.address,h.city,h.plan,h.beds,h.baths,h.sqft,h.price,h.wasPrice,h.price&&h.sqft?Math.round(h.price/h.sqft):'',h.ready,h.incentive,h.mlsNumber,h.kind==='site'?(h.mlsNumber?'Builder site + MLS':'Builder site'):'MLS',h.url])];
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv'}));a.download='builder-quick-move-in-homes.csv';document.body.appendChild(a);a.click();a.remove();return true;}
    if(action==='qm-scan'){if(!id){const res=await api('scan',{});if(!res||res.ok===false){feedback(res&&res.error||'Could not start the scan.');return true;}A.qmScan={queued:res.queued,results:[]};QM.data=null;paint();return true;}
      A.qmScan={running:true,results:[]};paint();
      const res=await api('scan',{id});A.qmScan=res&&res.ok?{results:res.results}:null;QM.data=null;paint();if(!res||res.ok===false)feedback(res&&res.error||'The scan did not finish.');return true;}
    if(action==='qm-hide'){const res=await api('home.hide',{id,hidden:t.dataset.v==='1'});QM.data=null;paint();feedback(res&&res.ok===false?res.error:t.dataset.v==='1'?'Home hidden.':'Home shown again.');return true;}
    if(action==='qm-status'){const res=await api('home.status',{id,status:t.dataset.st});QM.data=null;paint();feedback(res&&res.ok===false?res.error:t.dataset.st==='Gone'?'Marked sold / gone.':'Marked available.');return true;}
    if(action==='qm-del'){if(!confirm('Delete this home? A scan may find it again; Hide keeps it out.'))return true;const res=await api('home.delete',{id});A.qmEdit=null;QM.data=null;paint();feedback(res&&res.ok===false?res.error:'Home deleted.');return true;}
    if(action==='qm-src-del'){if(!confirm('Stop scanning this builder and remove it from the list? Its homes are kept.'))return true;const res=await api('source.delete',{id});A.qmSrcEdit=null;QM.data=null;paint();feedback(res&&res.ok===false?res.error:'Builder removed.');return true;}
    return false;}
  async function qmSubmit(f){const d=Object.fromEntries(new FormData(f)),api=(a,p)=>MockAPI.qmiAction(a,p);
    if(f.id==='qmHomeForm'){const res=await api('home.save',{id:A.qmEdit!=='new'?A.qmEdit:'',builder:d.builder,community:d.community,address:d.address,city:d.city,zip:d.zip,homesite:d.homesite,plan:d.plan,beds:d.beds,baths:d.baths,sqft:d.sqft,stories:d.stories,garage:d.garage,price:d.price,was_price:d.wasPrice,ready:d.ready,incentive:d.incentive,url:d.url,notes:d.notes});
      if(!res||res.ok===false){feedback(res&&res.error||'Not saved.');return;}A.qmEdit=null;QM.data=null;paint();feedback('Home saved.');return;}
    if(f.id==='qmPasteForm'){const btn=$('button.adm-mini',f);btn.disabled=true;btn.textContent='Reading…';const res=await api('extract',d);
      if(!res||res.ok===false){btn.disabled=false;btn.textContent='Find homes';feedback(res&&res.error||'Could not read that text.');return;}A.qmPaste=false;QM.data=null;paint();feedback(`${res.found} home${res.found===1?'':'s'} found: ${res.added} new, ${res.seen} already on the list.`);return;}
    if(f.id==='qmSourceForm'){const res=await api('source.save',{id:A.qmSrcEdit!=='new'?A.qmSrcEdit:'',builder:d.builder,url:d.url,active:!!d.active});if(!res||res.ok===false){feedback(res&&res.error||'Not saved.');return;}A.qmSrcEdit=null;QM.data=null;paint();feedback('Builder saved.');}}
  /* ======================= Newsletter (Dec 24, 2026) =======================
     Public: a Subscribe box (footer, Assumable and Turnkey rentals pages), a checkbox on Create account, and a card in
     Account settings. Admin → Settings → Newsletter: subscribers, editions, preview, test and send. Server: newsletter.js. */
  const NL_CONSENT='By subscribing you agree to get the SOS Realty newsletter of assumable-loan homes and turnkey rentals by email. Unsubscribe any time with the link in every email.';
  function nlBox(src){const u=MockAPI.currentUser&&MockAPI.currentUser();return `<section class="nl-box"><div class="nl-copy"><span class="nl-kicker">FREE NEWSLETTER</span><h3>New assumable homes and turnkey rentals, by email</h3><p>Low-rate loans you can take over and homes with a tenant already paying rent, in the Las Vegas Valley. Daily or weekly.</p></div>
    <form class="nl-form" data-nl-src="${esc(src)}"><label class="sr-only" for="nl-e-${esc(src).replace(/\W/g,'')}">Email</label><input id="nl-e-${esc(src).replace(/\W/g,'')}" type="email" name="email" required maxlength="200" autocomplete="email" placeholder="you@example.com" value="${esc(u&&u.email||'')}">
    <select name="frequency" aria-label="How often"><option value="weekly">Weekly</option><option value="daily">Daily</option></select><button class="studio-btn" type="submit">Subscribe</button>
    <p class="nl-consent">${esc(NL_CONSENT)}</p><p class="nl-msg" role="status" hidden></p></form></section>`;}
  async function nlSubmit(f){const d=Object.fromEntries(new FormData(f)),msg=f.querySelector('.nl-msg'),btn=f.querySelector('button[type=submit]');
    if(!MockAPI.nlAction){return;}btn.disabled=true;const res=await MockAPI.nlAction('subscribe',{email:d.email,frequency:d.frequency,source:f.dataset.nlSrc||'Website'});btn.disabled=false;
    if(msg){msg.hidden=false;msg.textContent=res&&res.ok?res.message:(res&&res.error)||'Could not subscribe. Please try again.';msg.classList.toggle('bad',!(res&&res.ok));}
    if(res&&res.ok)f.querySelector('input[name=email]').value=res.status==='Active'?f.querySelector('input[name=email]').value:'';}
  document.addEventListener('submit',e=>{const f=e.target&&e.target.closest&&e.target.closest('.nl-form');if(f){e.preventDefault();e.stopPropagation();nlSubmit(f);return;}
    const a=e.target&&e.target.id==='studioAuthForm'&&e.target.dataset.mode==='up'?e.target:null;if(a){const c=a.querySelector('input[name=nlSignup]');try{if(c&&c.checked)localStorage.setItem('sos_nl_signup',a.querySelector('select[name=nlFreq]')?.value||'weekly');else localStorage.removeItem('sos_nl_signup');}catch{}}},true);
  /* After Create account (and email verification), subscribe them if they ticked the box. */
  setInterval(async()=>{let f;try{f=localStorage.getItem('sos_nl_signup');}catch{return;}if(!f||!MockAPI.currentUser||!MockAPI.currentUser()||!MockAPI.nlAction)return;try{localStorage.removeItem('sos_nl_signup');}catch{}
    const res=await MockAPI.nlAction('subscribe',{frequency:f,source:'Account sign-up'});if(res&&res.ok){NLME.data=null;feedback(res.message||'You are subscribed to the newsletter.');}},3000);
  /* "Complete your profile" (Dec 25, 2026): after sign-in, a card when the account is missing a first name, last name,
     email or phone number. Names are saved right in the card; the phone is added in Account settings (it is verified by a
     texted code). Remind me later hides it for 7 days; × hides it until the next sign-in. */
  function profMissing(u){const n=String(u.name||'').replace(/\s+/g,' ').trim(),parts=n?n.split(' '):[],local=String(u.email||'').split('@')[0].toLowerCase();
    const fake=/@/.test(n)||(!!local&&n.toLowerCase()===local),m=[];
    if(!parts.length||fake)m.push('first');if(parts.length<2||fake)m.push('last');if(!u.email)m.push('email');
    // A phone is added with a texted code, so it is asked for only when texting is set up on the site.
    if(!u.phone&&MockAPI.smsReady&&MockAPI.smsReady())m.push('phone');
    return {m,first:fake?'':parts[0]||'',last:fake?'':parts.slice(1).join(' ')};}
  const PROF_LABEL={first:'first name',last:'last name',email:'email address',phone:'phone number'};
  const profKey=(u,k)=>`sos_prof_${k}_${u.id}`;
  function profHidden(u){try{if(sessionStorage.getItem(profKey(u,'closed')))return true;const t=Number(localStorage.getItem(profKey(u,'later'))||0);return t&&Date.now()<t;}catch{return false;}}
  function profCard(){const u=MockAPI.currentUser&&MockAPI.currentUser(),old=document.getElementById('profNudge');
    if(!u||!u.id||DataPorts.mode!=='database'||profHidden(u)){if(old)old.remove();return;}
    const p=profMissing(u);if(!p.m.length){if(old)old.remove();return;}
    if(old&&old.dataset.sig===p.m.join(','))return;if(old)old.remove();
    const list=p.m.map(k=>PROF_LABEL[k]),words=list.length>1?list.slice(0,-1).join(', ')+' and '+list.at(-1):list[0],needName=p.m.includes('first')||p.m.includes('last');
    const el=document.createElement('aside');el.id='profNudge';el.className='prof-nudge';el.dataset.sig=p.m.join(',');el.setAttribute('role','dialog');el.setAttribute('aria-label','Complete your profile');
    el.innerHTML=`<button type="button" class="prof-x" data-prof="close" aria-label="Close">×</button><h3>Complete your profile</h3><p>Please add your ${esc(words)}, so ${esc((MockAPI.flag&&MockAPI.flag('agent_first_name'))||'Janardhan')} can reach you about homes.</p>
      ${needName?`<form class="prof-form" data-prof-form><label>First name<input name="first" maxlength="40" autocomplete="given-name" value="${esc(p.first)}" required></label><label>Last name<input name="last" maxlength="40" autocomplete="family-name" value="${esc(p.last)}" required></label><button type="submit" class="studio-btn">Save name</button><p class="prof-msg" role="status" hidden></p></form>`:''}
      <div class="prof-btns">${p.m.includes('phone')?'<button type="button" class="studio-btn ghost" data-prof="phone">Add phone number</button>':''}${p.m.includes('email')?'<button type="button" class="studio-btn ghost" data-prof="phone">Add email</button>':''}<button type="button" class="adm-link" data-prof="later">Remind me later</button></div>`;
    document.body.appendChild(el);}
  document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-prof]');if(!b||!b.closest('#profNudge'))return;e.preventDefault();e.stopPropagation();const u=MockAPI.currentUser();if(!u)return;const k=b.dataset.prof;
    try{if(k==='close')sessionStorage.setItem(profKey(u,'closed'),'1');if(k==='later')localStorage.setItem(profKey(u,'later'),String(Date.now()+7*864e5));}catch{}
    if(k==='phone'){try{sessionStorage.setItem(profKey(u,'closed'),'1');}catch{}location.hash='#studio/account';setTimeout(()=>{A.acctOpen=true;paint();setTimeout(()=>{const s=$('.acct-set');if(s)s.scrollIntoView({block:'start',behavior:'smooth'});const ph=s&&[...s.querySelectorAll('h3')].find(h=>/Phone/.test(h.textContent));if(ph)ph.scrollIntoView({block:'center',behavior:'smooth'});},200);},150);}
    profCard();},true);
  document.addEventListener('submit',async e=>{const f=e.target&&e.target.closest&&e.target.closest('[data-prof-form]');if(!f)return;e.preventDefault();e.stopPropagation();
    const first=String(f.elements.first.value||'').replace(/\s+/g,' ').trim(),last=String(f.elements.last.value||'').replace(/\s+/g,' ').trim(),msg=f.querySelector('.prof-msg');
    if(!first||!last){msg.hidden=false;msg.textContent='Enter your first and last name.';return;}const btn=f.querySelector('button');btn.disabled=true;
    const res=await MockAPI.saveProfile(`${first} ${last}`);btn.disabled=false;if(!res||res.ok===false){msg.hidden=false;msg.textContent=(res&&res.error)||'Not saved. Please try again.';return;}
    feedback('Your name is saved.');profCard();paint();},true);
  setInterval(profCard,2500);
  const nlSignupBox=()=>`<label class="nl-signup"><input type="checkbox" name="nlSignup"> Email me new assumable homes and turnkey rentals <select name="nlFreq" aria-label="How often"><option value="weekly">weekly</option><option value="daily">daily</option></select></label>`;
  /* Account settings card. */
  const NLME={data:null,loading:false};
  async function nlMeLoad(){if(NLME.loading||!MockAPI.nlAction)return;NLME.loading=true;const r=await MockAPI.nlAction('me',{});NLME.loading=false;NLME.data=r&&r.ok?r:{status:'None'};if(state.route==='account')paint();}
  function nlAcctCard(){if(!MockAPI.nlAction||DataPorts.mode!=='database')return '';if(!NLME.data){setTimeout(nlMeLoad,0);return '';}const s=NLME.data,on=s.status==='Active';
    return `<div class="acct-card nl-acct" id="acctNl"><h3>Newsletter ${on?`<span class="tf-on">${s.frequency==='daily'?'Daily':'Weekly'}</span>`:''}</h3><p class="acct-note">New assumable-loan homes and turnkey rentals by email.${s.status==='Pending'?' Check your email to confirm.':''}</p>
      <div class="nl-acct-btns"><button type="button" class="studio-btn ${on&&s.frequency==='daily'?'ghost':''}" data-action="nl-me" data-v="daily">Daily</button><button type="button" class="studio-btn ${on&&s.frequency==='weekly'?'ghost':''}" data-action="nl-me" data-v="weekly">Weekly</button>${on?'<button type="button" class="studio-btn ghost" data-action="nl-me" data-v="off">Unsubscribe</button>':''}</div></div>`;}
  document.addEventListener('click',async e=>{const b=e.target.closest&&e.target.closest('[data-action="nl-me"]');if(!b)return;e.preventDefault();e.stopPropagation();b.disabled=true;
    const r=await MockAPI.nlAction('me',{set:b.dataset.v});NLME.data=null;feedback(r&&r.ok?(b.dataset.v==='off'?'You are unsubscribed.':r.message||'Saved.'):(r&&r.error)||'Not saved.');paint();},true);
  /* ---------- Admin → Settings → Newsletter ---------- */
  const NLA={data:null,loading:false,error:'',preview:null};
  async function nlaLoad(){if(NLA.loading)return;NLA.loading=true;NLA.error='';const r=await MockAPI.nlAction('state',{});NLA.loading=false;if(r&&r.ok)NLA.data=r;else NLA.error=r&&r.error||'Could not load the newsletter.';if(state.route==='admin'&&A.tab==='newsletter')paint();}
  const nlDate=v=>v?new Date(v).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'—';
  function admNewsletter(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">The newsletter needs the database. Start the site with the local server and sign in as an admin.</p>`;
    if(!NLA.data){if(!NLA.loading&&!NLA.error)setTimeout(nlaLoad,0);return NLA.error?`<p class="crm-empty big">${esc(NLA.error)} <button type="button" class="adm-mini" data-action="nla-reload">Try again</button></p>`:'<p class="crm-empty big">Loading the newsletter…</p>';}
    const D=NLA.data,subs=D.subscribers,act=subs.filter(s=>s.status==='Active'),q=String(A.nlQ||'').toLowerCase(),fs=A.nlStatus||'',ff=A.nlFreq||'';
    const list=subs.filter(s=>(!fs||s.status===fs)&&(!ff||s.frequency===ff)&&(!q||(s.email+' '+s.name+' '+s.source).toLowerCase().includes(q)));
    const box=(n,l,cls='')=>`<div class="cl-kpi ${cls}"><b>${n}</b><span>${esc(l)}</span></div>`;
    const P=NLA.preview;
    return `<p class="adm-muted pc-src">Daily (${esc(D.time)} Las Vegas time, only when something is new) and weekly (${esc(D.weekday==='Mon'?'Mondays':D.weekday)} at ${esc(D.time)}) emails of new assumable-loan homes and turnkey rentals. People who signed the Investor Access Agreement get addresses, photos and links; everyone else gets the same teasers as the website. Every email has an unsubscribe link. Sent through Resend.</p>
      ${D.problems.length?`<section class="crm-panel rf-banner bad"><p><b>Not ready to send:</b></p><ul>${D.problems.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></section>`:''}
      <section class="crm-panel rf-banner ${D.live?'':'warn'}"><p>${D.live?'<b>Live:</b> editions go to every confirmed subscriber.':`<b>Test mode:</b> editions go only to ${esc(D.testTo.join(', ')||'the test addresses')} (a signer and a teaser version). Turn on <b>Send to subscribers</b> in Configurations → Newsletter when you are ready.`}</p><div><button type="button" class="adm-link" data-action="adm-tab" data-tab="config">Configurations</button></div></section>
      <div class="cl-kpis">${box(act.length,'Subscribed')}${box(act.filter(s=>s.frequency==='daily').length,'Daily')}${box(act.filter(s=>s.frequency==='weekly').length,'Weekly')}${box(act.filter(s=>s.full).length,'Get full details')}${box(subs.filter(s=>s.status==='Pending').length,'Waiting to confirm')}${box(subs.filter(s=>s.status==='Unsubscribed').length,'Unsubscribed')}</div>
      <section class="crm-panel"><header><h3>Preview and send</h3></header><div class="nl-actions">
        ${['daily','weekly'].map(k=>`<div><b>${k==='daily'?'Daily':'Weekly'}</b> <button type="button" class="adm-mini ghost" data-action="nla-preview" data-k="${k}" data-v="full">Preview (signer)</button> <button type="button" class="adm-mini ghost" data-action="nla-preview" data-k="${k}" data-v="teaser">Preview (teaser)</button> <button type="button" class="adm-mini ghost" data-action="nla-test" data-k="${k}">Send test</button> ${D.live?`<button type="button" class="adm-mini" data-action="nla-send" data-k="${k}">Send today’s edition now</button>`:''}</div>`).join('')}
      </div>${P?`<div class="nl-preview"><p><b>Subject:</b> ${esc(P.subject)} <button type="button" class="adm-link" data-action="nla-preview-close">Close preview</button></p><iframe title="Newsletter preview" sandbox="" srcdoc="${esc(P.html)}"></iframe></div>`:''}</section>
      <section class="crm-panel"><header><h3>Editions</h3></header><div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Date</th><th>Edition</th><th>Subject</th><th>New Assumable</th><th>New Rentals</th><th>Sent</th><th>Failed</th><th>Status</th></tr></thead><tbody>
        ${D.issues.map(i=>`<tr><td class="cl-nowrap">${esc(i.edition_date)}</td><td>${i.kind==='daily'?'Daily':'Weekly'}${i.test?' <span class="adm-muted">(test)</span>':''}</td><td>${esc(i.subject||'—')}</td><td>${i.assumable_new??'—'}</td><td>${i.rentals_new??'—'}</td><td>${i.sent||0}${i.recipients?' of '+i.recipients:''}</td><td>${i.failed?`<span class="late">${i.failed}</span>`:'0'}</td><td>${esc(i.status)}${i.error?`<div class="late cp-note">${esc(i.error)}</div>`:''}</td></tr>`).join('')||'<tr><td colspan="8" class="adm-empty">No editions yet.</td></tr>'}</tbody></table></div></section>
      <section class="crm-panel"><header><h3>Subscribers (${subs.length})</h3><span><button type="button" class="adm-mini ghost" data-action="nla-csv">Export CSV</button> <button type="button" class="adm-link" data-action="nla-reload">Refresh</button></span></header>
        <form class="adm-filters crm-filters" id="nlFilters" onsubmit="return false"><label class="adm-search"><input name="nlQ" value="${esc(A.nlQ||'')}" placeholder="Search email, name, source…" aria-label="Search subscribers"></label>
          <select name="nlStatus" aria-label="Status">${[['','Every status'],['Active','Subscribed'],['Pending','Waiting to confirm'],['Unsubscribed','Unsubscribed']].map(([v,l])=>`<option value="${v}" ${fs===v?'selected':''}>${l}</option>`).join('')}</select>
          <select name="nlFreq" aria-label="Frequency">${[['','Daily and weekly'],['daily','Daily'],['weekly','Weekly']].map(([v,l])=>`<option value="${v}" ${ff===v?'selected':''}>${l}</option>`).join('')}</select></form>
        <div class="adm-table-wrap" id="nlSubs">${nlSubTable(list)}</div><p class="adm-muted ch-note">Only the person can confirm a subscription (by the link in the confirmation email, or by signing up while signed in). You can unsubscribe someone who asks you to.</p></section>`;}
  function nlSubTable(list){return `<table class="adm-table"><thead><tr><th>Email</th><th>Name</th><th>Frequency</th><th>Status</th><th>Details</th><th>Signed Up</th><th>Source</th><th>Last Sent</th><th></th></tr></thead><tbody>
    ${list.map(s=>`<tr class="${s.status==='Unsubscribed'?'br-ended':''}"><td>${esc(s.email)}</td><td>${esc(s.name||'—')}</td><td>${s.frequency==='daily'?'Daily':'Weekly'}</td><td>${s.status==='Active'?'Subscribed':s.status==='Pending'?'Waiting to confirm':esc(s.status)}${s.unsubHow?`<div class="adm-muted cp-note">${esc(s.unsubHow)} · ${esc(nlDate(s.unsubscribedAt))}</div>`:''}</td>
      <td>${s.full?'Full':'<span class="adm-muted">Teasers</span>'}</td><td class="cl-nowrap">${esc(nlDate(s.consentAt||s.createdAt))}</td><td>${esc(s.source||'—')}</td><td class="cl-nowrap">${esc(nlDate(s.lastSentAt))}${s.sends?` <span class="adm-muted">(${s.sends})</span>`:''}</td>
      <td class="adm-edit-col cl-nowrap">${s.status!=='Unsubscribed'?`<button type="button" class="adm-link" data-action="nla-freq" data-id="${esc(s.id)}" data-v="${s.frequency==='daily'?'weekly':'daily'}">Make ${s.frequency==='daily'?'weekly':'daily'}</button> <button type="button" class="adm-link" data-action="nla-unsub" data-id="${esc(s.id)}">Unsubscribe</button>`:''} <button type="button" class="adm-link danger" data-action="nla-del" data-id="${esc(s.id)}">Delete</button></td></tr>`).join('')||'<tr><td colspan="9" class="adm-empty">No subscribers yet.</td></tr>'}</tbody></table>`;}
  async function nlaDo(action,t){const api=(a,p)=>MockAPI.nlAction(a,p),id=t.dataset.id;
    if(action==='nla-reload'){NLA.data=null;NLA.error='';paint();return true;}
    if(action==='nla-preview'){t.disabled=true;const r=await api('preview',{kind:t.dataset.k,version:t.dataset.v});t.disabled=false;if(!r||!r.ok){feedback(r&&r.error||'No preview.');return true;}NLA.preview=r;paint();return true;}
    if(action==='nla-preview-close'){NLA.preview=null;paint();return true;}
    if(action==='nla-test'){t.disabled=true;t.textContent='Sending…';const r=await api('test',{kind:t.dataset.k});NLA.data=null;paint();feedback(r&&r.ok?`Test sent: ${r.sent} email${r.sent===1?'':'s'} (signer and teaser versions).`:(r&&r.error)||'The test was not sent.');return true;}
    if(action==='nla-send'){if(!confirm(`Send today’s ${t.dataset.k} edition to every ${t.dataset.k} subscriber now? It will not go out again at 7 AM today.`))return true;t.disabled=true;const r=await api('send',{kind:t.dataset.k});NLA.data=null;paint();
      feedback(r&&r.ok?(r.nothingNew?'Nothing new today, so nothing was sent.':`Sent to ${r.sent}${r.failed?', '+r.failed+' failed':''}${r.left?', '+r.left+' still to go (they go out in the next 15 minutes)':''}.`):(r&&r.error)||'Not sent.');return true;}
    if(action==='nla-freq'||action==='nla-unsub'){if(action==='nla-unsub'&&!confirm('Unsubscribe this person? Only they can subscribe again.'))return true;const r=await api('sub.update',action==='nla-freq'?{id,frequency:t.dataset.v}:{id,status:'Unsubscribed'});NLA.data=null;paint();feedback(r&&r.ok?'Saved.':(r&&r.error)||'Not saved.');return true;}
    if(action==='nla-del'){if(!confirm('Delete this subscriber and their sign-up record? To stop emails but keep the record, use Unsubscribe.'))return true;const r=await api('sub.delete',{id});NLA.data=null;paint();feedback(r&&r.ok?'Deleted.':(r&&r.error)||'Not deleted.');return true;}
    if(action==='nla-csv'){const q=v=>`"${String(v??'').replace(/"/g,'""')}"`,rows=[['Email','Name','Frequency','Status','Full Details','Signed Up','Confirmed','Source','Unsubscribed','How','Last Sent','Emails Sent'],...NLA.data.subscribers.map(s=>[s.email,s.name,s.frequency,s.status,s.full?'Yes':'No',s.consentAt||s.createdAt,s.confirmedAt,s.source,s.unsubscribedAt,s.unsubHow,s.lastSentAt,s.sends])];
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv'}));a.download='newsletter-subscribers.csv';document.body.appendChild(a);a.click();a.remove();return true;}
    return false;}
  function nlaInput(e){const el=e.target,f=el.closest&&el.closest('#nlFilters');if(!f||!el.name)return false;A[el.name]=el.value;const D=NLA.data;if(!D)return true;const q=String(A.nlQ||'').toLowerCase(),fs=A.nlStatus||'',ff=A.nlFreq||'';
    const w=$('#nlSubs');if(w)w.innerHTML=nlSubTable(D.subscribers.filter(s=>(!fs||s.status===fs)&&(!ff||s.frequency===ff)&&(!q||(s.email+' '+s.name+' '+s.source).toLowerCase().includes(q))));return true;}
  function qmInput(e){const el=e.target,f=el.closest&&el.closest('#qmFilters');if(!f||!el.name)return false;A[el.name]=el.type==='checkbox'?el.checked:el.value;A.qmMore=0;if(el.name==='qmBuilder'||el.name==='qmHidden'){paint();return true;}const r=$('#qmResults');if(r)r.innerHTML=qmResults();return true;}
  /* ======================= Admin → Greetings ======================= */
  const grWhen=iso=>iso?new Date(iso).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'—';
  const grIn=n=>n===0?'<b class="gr-today">Today</b>':n===1?'Tomorrow':`In ${n} days`;
  const grStatus=s=>!s?'<span class="adm-muted">Not yet</span>':`<span class="gr-st ${/^Failed/.test(s)?'bad':/^Skipped/.test(s)?'skip':/^Test/.test(s)?'test':'ok'}">${esc(s)}</span>`;
  function admGreetings(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Greetings run on the database. Start the site with the local server and sign in as an admin.</p>`;
    const g=MockAPI.getGreetings();if(!g)return `<p class="crm-empty big">Loading greetings…</p>`;
    const lr=g.lastRun,name=(id,f,l)=>`<button type="button" class="tk-lead ch-name" data-action="crm-open-task-lead" data-id="${esc(id)}" title="Open lead ${esc(id)}">${esc([f,l].filter(Boolean).join(' ')||id)}</button>`;
    const onOff=(on,label)=>`<span class="gr-chip ${on?'on':'off'}">${label}: ${on?'On':'Off'}</span>`;
    const banner=g.mode==='test'
      ?`<div class="gr-banner test"><b>Test mode.</b> Production is No, so every greeting is sent from <b>${esc(g.fromEmail)}</b> to <b>${esc(g.toEmail)}</b> with [TEST] in the subject. Clients never receive them.</div>`
      :`<div class="gr-banner live"><b>Live.</b> Production is Yes, so greetings are sent from <b>${esc(g.fromEmail)}</b> to each client’s email on their lead.</div>`;
    const last=lr?`Last run ${esc(grWhen(lr.at))} (${esc(lr.trigger||'')}): ${lr.error?`<span class="gr-st bad">failed: ${esc(lr.error)}</span>`:`${lr.birthdays} birthday${lr.birthdays===1?'':'s'}, ${lr.anniversaries} loan anniversar${lr.anniversaries===1?'y':'ies'} and ${lr.homeAnniversaries||0} home anniversar${lr.homeAnniversaries===1?'y':'ies'} due today; ${lr.sent} sent, ${lr.already} already done, ${lr.skipped} skipped, ${lr.failed} failed.`}`:'Not run yet.';
    const up=g.upcoming||[];
    return `${banner}
      <div class="crm-top"><div class="gr-chips">${onOff(g.birthdaysOn,'Birthday wishes')}${onOff(g.anniversariesOn,'Loan anniversaries')}${onOff(g.homeAnniversariesOn,'Home closing anniversaries')}<span class="gr-chip">${g.review?'Saved as Gmail drafts':'Sent automatically'}</span><button type="button" class="adm-link" data-action="adm-tab" data-tab="config">Change in Configuration →</button></div>
        <div class="crm-top-actions"><button type="button" class="adm-mini" data-action="gr-run">Run today’s greetings now</button></div></div>
      <p class="adm-muted gr-sched">${esc(g.schedule)}. Today is ${esc(chDate(g.today))} in Pacific time. ${last}</p>
      <section class="crm-panel"><header><h3>Coming up in the next 30 days</h3><span class="adm-muted">${up.length} greeting${up.length===1?'':'s'}</span></header>
      <div class="adm-table-wrap"><table class="adm-table gr-table"><thead><tr><th>Date</th><th>When</th><th>Greeting</th><th>Name</th><th>Email</th><th>Details</th><th>This year</th><th></th></tr></thead><tbody>
      ${up.map(u=>`<tr><td data-sort="${esc(u.date)}" class="cl-nowrap">${esc(chDate(u.date))}</td><td data-sort="${u.inDays}">${grIn(u.inDays)}</td><td>${esc(u.kind)}</td><td>${name(u.leadId,u.firstName,u.lastName)}</td>
        <td>${u.email?esc(u.email)+(u.blocked?' <span class="gr-st skip">Do not contact</span>':''):'<span class="gr-st skip">No email</span>'}</td><td>${u.kind==='Birthday'?'—':esc(`${u.years} year${u.years===1?'':'s'} · ${u.address}`)}</td>
        <td>${grStatus(u.status)}</td><td class="adm-edit-col"><button type="button" class="adm-mini" data-action="gr-send" data-kind="${esc(u.kind)}" data-id="${esc(u.leadId)}" data-ref="${esc(u.refId||'')}" ${!u.email||u.blocked?'disabled':''} title="Send this greeting now, whatever the date">Send now</button></td></tr>`).join('')||`<tr><td colspan="8" class="adm-empty">No birthdays or anniversaries in the next 30 days. Birthdays come from Date of Birth on leads, loan anniversaries from Closing/Signing Date in Closed loans, and home anniversaries from Close Date in Closed homes.</td></tr>`}
      </tbody></table></div></section>
      <section class="crm-panel"><header><h3>Greetings sent</h3><span class="adm-muted">Most recent 100</span></header>
      <div class="adm-table-wrap"><table class="adm-table gr-table"><thead><tr><th>When</th><th>Greeting</th><th>Name</th><th>Sent to</th><th>Status</th><th>Started by</th><th>Subject or error</th></tr></thead><tbody>
      ${(g.log||[]).map(r=>`<tr><td data-sort="${esc(r.at)}" class="cl-nowrap">${esc(grWhen(r.at))}</td><td>${esc(r.kind)}</td><td>${name(r.leadId,r.name,'')}</td><td>${esc(r.to||'—')}${r.mode==='test'&&r.intended?`<small class="adm-muted ch-id">for ${esc(r.intended)}</small>`:''}</td><td>${grStatus(r.status)}</td><td>${esc(r.trigger||'')}</td><td>${r.error?`<span class="gr-err">${esc(r.error)}</span>`:esc(r.subject||'—')}</td></tr>`).join('')||`<tr><td colspan="7" class="adm-empty">Nothing sent yet.</td></tr>`}
      </tbody></table></div></section>`;}
  async function grDo(action,t){
    if(action==='gr-run'){t.disabled=true;t.textContent='Running…';const res=await MockAPI.runGreetings();const s=res&&res.summary;
      feedback(res&&res.ok===false?res.error:s?`Done: ${s.sent} sent, ${s.already} already done, ${s.skipped} skipped, ${s.failed} failed.${s.birthdays+s.anniversaries?'':' No birthdays or anniversaries today.'}`:'Done.');paint();return true;}
    if(action==='gr-send'){const g=MockAPI.getGreetings(),to=g&&g.mode==='test'?g.toEmail:'the client';if(!confirm(`Send the ${t.dataset.kind.toLowerCase()} email now to ${to}?`))return true;
      t.disabled=true;const res=await MockAPI.sendGreeting(t.dataset.kind,t.dataset.id,t.dataset.ref);feedback(res&&res.ok===false?res.error:`${g&&g.review?'Gmail draft created for':'Sent to'} ${res.to}.`);paint();return true;}
    return false;}
  /* ======================= Admin → Closed home payments ======================= */
  const cpMoney=n=>n==null?'—':(Number(n)<0?'-$':'$')+Math.abs(Number(n)).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const cpPct=n=>n==null?'—':(+Number(n).toFixed(3))+'%';
  const cpNum=v=>{const s=String(v??'').replace(/[$,%\s]/g,'');return s===''||isNaN(+s)?null:+s;};
  const cpR2=n=>Math.round(n*100)/100,cpR3=n=>Math.round(n*1000)/1000;
  const cpSt=s=>!s?'—':`<span class="gr-st ${/^(Received|Paid)$/.test(s)?'':/^On Hold$/.test(s)?'bad':/^Partially/.test(s)?'test':'skip'}">${esc(s)}</span>`;
  function cpFiltered(){const q=A.cpQ.toLowerCase();return MockAPI.getPayments().filter(p=>(!q||[p.closedHomeId,p.firstName,p.lastName,p.address,p.leadId,p.janaComments,p.neethaComments].join(' ').toLowerCase().includes(q))&&fMatch(A.cpYear,p.closeDate?String(p.closeDate).slice(0,4):'')&&fMatch(A.cpJana,p.janaStatus)&&fMatch(A.cpNeetha,p.neethaStatus));}
  function cpRows(){const ls=cpFiltered(),all=MockAPI.getPayments(),sum=k=>ls.reduce((t,p)=>t+(p[k]||0),0);
    const name=(p,k)=>p.homeMissing?`<span class="adm-muted">Closed home removed</span>`:`<button type="button" class="tk-lead ch-name" data-action="crm-open-task-lead" data-id="${esc(p.leadId)}" title="Open lead ${esc(p.leadId)}">${esc(p[k]||'—')}</button>`;
    const m=(v)=>`<td data-sort="${v??''}" class="cl-num">${cpMoney(v)}</td>`,pc=(v)=>`<td data-sort="${v??''}" class="cl-num">${cpPct(v)}</td>`,tx=v=>`<td class="cp-note">${v?esc(v):'—'}</td>`;
    return `<div class="ch-kpis cp-kpis"><div><span>GROSS COMMISSION</span><b>${cpMoney(sum('grossCommission'))}</b><small>${ls.length} of ${all.length}</small></div><div><span>NET COMMISSION</span><b>${cpMoney(sum('netCommission'))}</b></div><div><span>AFTER TAX</span><b>${cpMoney(sum('afterTax'))}</b></div><div><span>NEETHA COMMISSION</span><b>${cpMoney(sum('neethaCommission'))}</b><small>${cpMoney(ls.filter(p=>p.neethaStatus!=='Paid').reduce((t,p)=>t+(p.neethaCommission||0),0))} not paid</small></div></div>
      <div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table cl-table cp-table"><thead><tr><th>Closed Home ID</th><th>First Name</th><th>Last Name</th><th>Address</th><th>Purchase Price</th><th>Gross Commission $</th><th>Gross Commission %</th><th>Commission Incentive $</th><th>Commission Incentive %</th><th>Net Commission $</th><th>Net Commission %</th><th>Jana-Payment Status</th><th>Jana-Payment Comments</th><th>Tax %</th><th>After Tax Amount</th><th>Neetha Commission %</th><th>Neetha Commission $</th><th>Neetha Payment Status</th><th>Neetha Payment Date</th><th>Neetha Payment Comments</th><th></th></tr></thead><tbody>
      ${ls.map(p=>`<tr><td><button type="button" class="adm-link" data-action="cp-open-home" data-id="${esc(p.closedHomeId)}" title="Open this closed home">${esc(p.closedHomeId)}</button></td><td data-sort="${esc(String(p.firstName).toLowerCase())}">${name(p,'firstName')}</td><td data-sort="${esc(String(p.lastName).toLowerCase())}">${name(p,'lastName')}</td><td class="cl-wide">${esc(p.address||'—')}</td>
        ${m(p.purchasePrice)}${m(p.grossCommission)}${pc(p.grossPct)}${m(p.incentive)}${pc(p.incentivePct)}${m(p.netCommission)}${pc(p.netPct)}<td>${cpSt(p.janaStatus)}</td>${tx(p.janaComments)}${pc(p.taxPct)}${m(p.afterTax)}${pc(p.neethaPct)}${m(p.neethaCommission)}<td>${cpSt(p.neethaStatus)}</td>
        <td data-sort="${esc(p.neethaDate)}">${p.neethaDate?esc(chDate(p.neethaDate)):'—'}</td>${tx(p.neethaComments)}
        <td class="adm-edit-col"><button type="button" class="adm-mini" data-action="cp-edit" data-id="${esc(p.id)}">Edit</button> <button type="button" class="adm-link danger" data-action="cp-del" data-id="${esc(p.id)}">Delete</button></td></tr>`).join('')||`<tr><td colspan="21" class="adm-empty">${all.length?'No payments match these filters.':'No payments yet. Use + Add payment, or the Payment button on a closed home.'}</td></tr>`}
      </tbody></table></div>`;}
  function cpForm(){const e=A.payEdit;if(!e)return '';const cur=e!=='new'?MockAPI.getPayments().find(p=>p.id===e):null,homeId=cur?cur.closedHomeId:(A.payPrefill||''),home=MockAPI.getClosed().find(c=>c.id===homeId);
    const used=new Set(MockAPI.getPayments().map(p=>p.closedHomeId)),homes=MockAPI.getClosed().filter(c=>!used.has(c.id)||c.id===homeId);
    const v=k=>cur&&cur[k]!=null?esc(cur[k]):'';
    const ro=(label,id,val)=>`<label>${label}<input id="${id}" disabled value="${esc(val??'')}"></label>`;
    const num=(k,label,attrs)=>`<label>${label}<input name="${k}" type="number" min="0" ${attrs} value="${v(k)}"></label>`;
    const sel=(k,label,list)=>`<label>${label}<select name="${k}"><option value="">—</option>${list.map(x=>`<option ${cur&&cur[k]===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label>`;
    const sec=t=>`<h4 class="cl-sec">${t}</h4>`;
    return `<form class="crm-panel ch-form" id="admPayForm"><header><h3>${cur?'Edit payment':'Add a payment'}</h3><button type="button" class="adm-link" data-action="cp-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      ${sec('Closed home')}<label class="wide">Closed Home<select name="closedHomeId" required ${cur?'':''}><option value="">Choose a closed home…</option>${homes.map(c=>`<option value="${esc(c.id)}" ${c.id===homeId?'selected':''}>${esc(c.id)} · ${esc([c.firstName,c.lastName].filter(Boolean).join(' '))} · ${esc(c.address)} · ${usd(c.salePrice)}</option>`).join('')}</select><small class="adm-muted">Name, address and purchase price come from the closed home. Each closed home has one payment record.</small></label>
      ${ro('First Name','cpFirst',home?.firstName)}${ro('Last Name','cpLast',home?.lastName)}${ro('Address','cpAddr',home?.address)}${ro('Purchase Price','cpPrice',home?usd(home.salePrice):'')}
      ${sec('Commission')}${num('grossCommission','Gross Commission $','step="0.01"')}${num('grossPct','Gross Commission %','step="0.001" max="100"')}${num('incentive','Commission Incentive $','step="0.01"')}${num('incentivePct','Commission Incentive %','step="0.001" max="100"')}
      ${num('netCommission','Net Commission $','step="0.01" disabled title="Gross Commission less Commission Incentive"')}${num('netPct','Net Commission %','step="0.001" disabled title="Net Commission as a % of the purchase price"')}
      ${sec('Jana payment')}${sel('janaStatus','Jana-Payment Status',MockAPI.JANA_STATUSES)}${num('taxPct','Tax %','step="0.001" max="100"')}${ro('After Tax Amount','cpAfterTax',cur&&cur.afterTax!=null?cpMoney(cur.afterTax):'')}<label class="wide">Jana-Payment Comments<textarea name="janaComments" rows="2" maxlength="2000">${v('janaComments')}</textarea></label>
      ${sec('Neetha payment')}${num('neethaPct','Neetha Commission %','step="0.001" max="100"')}${num('neethaCommission','Neetha Commission $','step="0.01"')}${sel('neethaStatus','Neetha Payment Status',MockAPI.NEETHA_STATUSES)}<label>Neetha Payment Date<input name="neethaDate" type="date" min="1990-01-01" value="${v('neethaDate')}"></label><label class="wide">Neetha Payment Comments<textarea name="neethaComments" rows="2" maxlength="2000">${v('neethaComments')}</textarea></label>
      </div><p class="adm-muted ch-note">Enter either the $ or the % and the other fills in. Gross, Incentive and Net % are of the purchase price; Neetha % is of the Net Commission. Net Commission is worked out as Gross less Incentive and can\u2019t be edited. After Tax Amount is Net Commission less Tax %.</p><div class="crm-form-foot"><button class="adm-mini">${cur?'Save changes':'Add payment'}</button></div></form>`;}
  function admPayments(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Payments are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const years=[...new Set(MockAPI.getPayments().map(p=>String(p.closeDate).slice(0,4)).filter(Boolean))].sort().reverse();
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}"><option value="">${label}</option>${list.map(x=>`<option ${String(A[name])===String(x)?'selected':''}>${esc(x)}</option>`).join('')}${BLANK_OPT(A[name])}</select>`;
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="admPayFilters" onsubmit="return false"><label class="adm-search"><input name="cpQ" value="${esc(A.cpQ)}" placeholder="Search closed home ID, name, address, comments…" aria-label="Search payments"></label>${sel('cpYear','Any year',years)}${sel('cpJana','Jana status',MockAPI.JANA_STATUSES)}${sel('cpNeetha','Neetha status',MockAPI.NEETHA_STATUSES)}</form>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="cp-edit" data-id="new">+ Add payment</button>${imButton('home_payments')}<button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="closed_home_payments">Export CSV</button></div></div>
      ${imPanel('home_payments')}${cpForm()}<div id="cpResults">${cpRows()}</div>`;}
  /* Keep each $ and % pair in step. Net follows Gross less Incentive until it is typed over. */
  function cpRecalc(f,changed){const E=f.elements,home=MockAPI.getClosed().find(c=>c.id===E.closedHomeId.value),price=home?home.salePrice:null;
    const set=(k,v)=>{E[k].value=v==null||!isFinite(v)?'':String(v);};
    const sync=(dk,pk,base)=>{const d=cpNum(E[dk].value),p=cpNum(E[pk].value);if(changed===pk){set(dk,p!=null&&base?cpR2(base*p/100):null);}else{set(pk,d!=null&&base?cpR3(d/base*100):(changed===dk?null:p));}};
    sync('grossCommission','grossPct',price);sync('incentive','incentivePct',price);
    {const g=cpNum(E.grossCommission.value),i=cpNum(E.incentive.value),n=g!=null?cpR2(g-(i||0)):null;set('netCommission',n);set('netPct',n!=null&&price?cpR3(n/price*100):null);}
    const net=cpNum(E.netCommission.value);if(changed==='neethaPct')f.dataset.neethaBy='pct';else if(changed==='neethaCommission')f.dataset.neethaBy='amt';if(f.dataset.neethaBy==='pct'&&changed!=='neethaPct'){const p=cpNum(E.neethaPct.value);set('neethaCommission',p!=null&&net?cpR2(net*p/100):cpNum(E.neethaCommission.value));}else sync('neethaCommission','neethaPct',net);
    const tax=cpNum(E.taxPct.value),at=$('#cpAfterTax');if(at)at.value=net!=null?cpMoney(cpR2(net*(1-(tax||0)/100))):'';}
  async function cpDo(action,t){const id=t.dataset.id;
    if(action==='cp-edit'){A.payEdit=id;A.payPrefill=null;paint();setTimeout(()=>{const f=$('#admPayForm');if(f){cpRecalc(f,'');f.scrollIntoView({block:'start',behavior:'smooth'});}},0);return true;}
    if(action==='cp-for-home'){const ex=MockAPI.getPayments().find(p=>p.closedHomeId===id);Object.assign(A,{tab:'payments',payEdit:ex?ex.id:'new',payPrefill:ex?null:id,cpQ:'',cpYear:'',cpJana:'',cpNeetha:''});paint();root.scrollTo({top:0,behavior:'instant'});admTop();setTimeout(()=>{const f=$('#admPayForm');if(f){cpRecalc(f,'');}},0);return true;}
    if(action==='cp-open-home'){Object.assign(A,{tab:'closed',chView:'list',chQ:id,chYear:'',chSide:'',chFin:'',closedEdit:id});C.lead=null;paint();setTimeout(()=>$('#admClosedForm')?.scrollIntoView({block:'start'}),0);return true;}
    if(action==='cp-cancel'){A.payEdit=null;A.payPrefill=null;paint();return true;}
    if(action==='cp-del'){const p=MockAPI.getPayments().find(x=>x.id===id);if(!confirm(`Delete the payment record for ${p?.address||'this closed home'}? This cannot be undone. The closed home is kept.`))return true;const res=await MockAPI.deletePayment(id);feedback(res&&res.ok===false?res.error:'Payment deleted.');if(A.payEdit===id)A.payEdit=null;paint();return true;}
    return false;}
  async function cpSubmit(f){const d=Object.fromEntries(new FormData(f));if(A.payEdit&&A.payEdit!=='new')d.id=A.payEdit;
    const res=await MockAPI.savePayment(d);if(res&&res.ok===false){feedback(res.error||'Not saved.');return;}
    A.payEdit=null;A.payPrefill=null;feedback('Payment saved.');paint();}
  function cpInput(e){const el=e.target;
    const ff=el.closest('#admPayFilters');if(ff&&el.name in A){A[el.name]=el.value;const r=$('#cpResults');if(r)r.innerHTML=cpRows();return true;}
    const f=el.closest('#admPayForm');if(!f)return false;
    if(el.name==='closedHomeId'){if(e.type!=='change')return true;const h=MockAPI.getClosed().find(c=>c.id===el.value);[['cpFirst','firstName'],['cpLast','lastName'],['cpAddr','address']].forEach(([i,k])=>{$('#'+i).value=h?h[k]||'':'';});$('#cpPrice').value=h?usd(h.salePrice):'';cpRecalc(f,'');return true;}
    if(['grossCommission','grossPct','incentive','incentivePct','taxPct','neethaCommission','neethaPct'].includes(el.name)&&e.type==='input'){cpRecalc(f,el.name);return true;}
    return false;}
  /* ======================= Admin → Closed loan payments ======================= */
  /* Same formulas as loan-payments.js (the Closed Loans Payments spreadsheet). */
  const lpR2=x=>x==null?null:Math.round(Number((x*100).toPrecision(12)))/100;
  function lpCalc(p){const n=v=>Number(String(v??'').replace(/[$,%\s]/g,''))||0,neg=v=>-Math.abs(n(v));
    const netComp=n(p.lenderComp)+neg(p.uwFee)+neg(p.lenderCredit),tvFee=p.channel==='Broker'?-399:0,bc=neg(p.brokerComp),tp=neg(p.thirdParty);
    const adminFee=p.employment==='W2'?-1*(netComp+bc+tp+tvFee)*0.10:0,finalComp=netComp+bc+tp+tvFee+adminFee;
    const reimbursement=n(p.creditReportFee)+n(p.appraisalFee)+n(p.voeFee)+n(p.borrowerProcessingFee),netPct=p.employment==='1099'?75:100,afterTax=finalComp*netPct/100;
    return {netComp:lpR2(netComp),tvFee,adminFee:lpR2(adminFee)||0,finalComp:lpR2(finalComp),reimbursement:lpR2(reimbursement),netPct,afterTax:lpR2(afterTax),neethaPayment:lpR2(afterTax*n(p.paymentPct)/100)};}
  /* [key, label, kind]: in = typed, calc = formula (not editable), link = from the closed loan. */
  const LP_COLS=[['channel','NDC/Broker Channel/LF','in'],['employment','W2/1099/LF','in'],['lenderComp','Broker/Lender Comp (+)','m'],['uwFee','UW Fee (-)','m'],['lenderCredit','Lender Credit (-)','m'],['netComp','Net Comp','cm'],
    ['brokerComp','Broker Comp (-)','m'],['thirdParty','3rd Party Services (-)','m'],['tvFee','Tri Valley Processing Fee (-)','cm'],['adminFee','Admin Fee (W2) (-)','cm'],['finalComp','Final Compensation','cm'],
    ['creditPaidBy','Credit Report Paid By','in'],['appraisalPaidBy','Appraisal Paid By','in'],['creditReportFee','Credit Report Fee (+)','m'],['appraisalFee','Appraisal Fee (+)','m'],['voeFee','VOE (+)','m'],['borrowerProcessingFee','Processing Fee Paid by Borrower (+)','m'],['reimbursement','Final Reimbursement','cm'],
    ['janaStatus','Jana Payment Status','st'],['janaComments','Jana Payment Comments','note'],['netPct','Net %','cp'],['afterTax','After Tax Amount','cm'],['paymentPct','% of Payment','p'],['neethaPayment','Neetha Payment','cm'],['neethaStatus','Neetha Payment Status','st'],['neethaDate','Neetha Pay Date','d'],['neethaComments','Neetha Payment Comments','note']];
  function lpFiltered(){const q=A.lpQ.toLowerCase();return MockAPI.getLoanPayments().filter(p=>(!q||[p.closedLoanId,p.firstName,p.lastName,p.address,p.leadId,p.janaComments,p.neethaComments].join(' ').toLowerCase().includes(q))&&fMatch(A.lpYear,p.closingDate?String(p.closingDate).slice(0,4):'')&&fMatch(A.lpChannel,p.channel)&&fMatch(A.lpJana,p.janaStatus)&&fMatch(A.lpNeetha,p.neethaStatus));}
  function lpCell(p,[k,,kind]){const v=p[k],calc=kind[0]==='c'?' lp-calc':'';
    if(kind==='m'||kind==='cm')return `<td data-sort="${v??''}" class="cl-num${calc}">${v==null?'—':cpMoney(v)}</td>`;
    if(kind==='p'||kind==='cp')return `<td data-sort="${v??''}" class="cl-num${calc}">${cpPct(v)}</td>`;
    if(kind==='st')return `<td>${cpSt(v)}</td>`;if(kind==='d')return `<td data-sort="${esc(v)}">${v?esc(chDate(v)):'—'}</td>`;if(kind==='note')return `<td class="cp-note">${v?esc(v):'—'}</td>`;
    return `<td>${v?esc(v):'—'}</td>`;}
  function lpRows(){const ls=lpFiltered(),all=MockAPI.getLoanPayments(),sum=k=>ls.reduce((t,p)=>t+(p[k]||0),0);
    const name=(p,k)=>p.loanMissing?`<span class="adm-muted">Closed loan removed</span>`:`<button type="button" class="tk-lead ch-name" data-action="crm-open-task-lead" data-id="${esc(p.leadId)}" title="Open lead ${esc(p.leadId)}">${esc(p[k]||'—')}</button>`;
    return `<div class="ch-kpis cp-kpis"><div><span>FINAL COMPENSATION</span><b>${cpMoney(sum('finalComp'))}</b><small>${ls.length} of ${all.length}</small></div><div><span>AFTER TAX</span><b>${cpMoney(sum('afterTax'))}</b></div><div><span>REIMBURSEMENTS</span><b>${cpMoney(sum('reimbursement'))}</b></div><div><span>NEETHA PAYMENTS</span><b>${cpMoney(sum('neethaPayment'))}</b><small>${cpMoney(lpR2(ls.filter(p=>p.neethaStatus!=='Paid').reduce((t,p)=>t+(p.neethaPayment||0),0)))} not paid</small></div></div>
      <p class="adm-muted lp-legend"><span class="lp-swatch"></span> Shaded columns are formulas and can’t be edited.</p>
      <div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table cl-table cp-table lp-table"><thead><tr><th>Closed Loans ID</th><th>First Name</th><th>Last Name</th><th>Address</th><th>Loan Amount</th>${LP_COLS.map(c=>`<th${c[2][0]==='c'?' class="lp-calc"':''}>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>
      ${ls.map(p=>`<tr><td><button type="button" class="adm-link" data-action="lp-open-loan" data-id="${esc(p.closedLoanId)}" title="Open this closed loan">${esc(p.closedLoanId)}</button></td><td data-sort="${esc(String(p.firstName).toLowerCase())}">${name(p,'firstName')}</td><td data-sort="${esc(String(p.lastName).toLowerCase())}">${name(p,'lastName')}</td><td class="cl-wide">${esc(p.address||'—')}</td><td data-sort="${p.loanAmount??''}" class="cl-num">${p.loanAmount!=null?usd(p.loanAmount):'—'}</td>
        ${LP_COLS.map(c=>lpCell(p,c)).join('')}<td class="adm-edit-col"><button type="button" class="adm-mini" data-action="lp-edit" data-id="${esc(p.id)}">Edit</button> <button type="button" class="adm-link danger" data-action="lp-del" data-id="${esc(p.id)}">Delete</button></td></tr>`).join('')||`<tr><td colspan="${LP_COLS.length+6}" class="adm-empty">${all.length?'No payments match these filters.':'No loan payments yet. Use + Add loan payment, or the Payment button on a closed loan.'}</td></tr>`}
      </tbody></table></div>`;}
  function lpForm(){const e=A.loanPayEdit;if(!e)return '';const cur=e!=='new'?MockAPI.getLoanPayments().find(p=>p.id===e):null,loanId=cur?cur.closedLoanId:(A.loanPayPrefill||''),loan=MockAPI.getClosedLoans().find(c=>c.id===loanId);
    const used=new Set(MockAPI.getLoanPayments().map(p=>p.closedLoanId)),loans=MockAPI.getClosedLoans().filter(c=>!used.has(c.id)||c.id===loanId);
    const val=k=>cur?(cur[k]??''):(k==='paymentPct'?20:'');
    const ro=(label,id,v,cls='')=>`<label class="${cls}">${label}<input id="${id}" disabled value="${esc(v??'')}"></label>`;
    const calc=(k,label)=>`<label class="lp-calc-field">${label}<input data-calc="${k}" disabled value=""></label>`;
    const amt=(k,label,sign)=>`<label>${label}<input name="${k}" type="number" step="0.01" ${sign==='+'?'min="0"':''} inputmode="decimal" value="${esc(val(k)!==''&&val(k)!=null&&sign==='-'?Math.abs(val(k)):val(k))}" ${sign==='-'?'placeholder="Deducted"':''}></label>`;
    const sel=(k,label,list,req)=>`<label>${label}<select name="${k}" ${req?'required':''}><option value="">${req?'Choose…':'—'}</option>${list.map(x=>`<option ${String(val(k))===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label>`;
    const txt=(k,label)=>`<label>${label}<input name="${k}" maxlength="60" list="lpPaidBy" value="${esc(val(k))}"></label>`;
    const sec=t=>`<h4 class="cl-sec">${t}</h4>`;
    return `<form class="crm-panel ch-form" id="admLoanPayForm"><header><h3>${cur?'Edit loan payment':'Add a loan payment'}</h3><button type="button" class="adm-link" data-action="lp-cancel">Cancel</button></header><div class="crm-grid ch-grid">
      ${sec('Closed loan')}<label class="wide">Closed Loan<select name="closedLoanId" required><option value="">Choose a closed loan…</option>${loans.map(c=>`<option value="${esc(c.id)}" ${c.id===loanId?'selected':''}>${esc(c.id)}${c.internalLoanNo?' · #'+esc(c.internalLoanNo):''} · ${esc([c.firstName,c.lastName].filter(Boolean).join(' '))} · ${esc(c.address)} · ${usd(c.loanAmount)}</option>`).join('')}</select><small class="adm-muted">Name, address and loan amount come from the closed loan. Each closed loan has one payment record.</small></label>
      ${ro('First Name','lpFirst',loan?.firstName)}${ro('Last Name','lpLast',loan?.lastName)}${ro('Address','lpAddr',loan?.address)}${ro('Loan Amount','lpAmt',loan?usd(loan.loanAmount):'')}
      ${sec('Compensation')}${sel('channel','NDC/Broker Channel/LF',MockAPI.LP_CHANNELS,true)}${sel('employment','W2/1099/LF',MockAPI.LP_EMPLOYMENT,true)}${amt('lenderComp','Broker/Lender Comp (+)','+')}${amt('uwFee','UW Fee (−)','-')}${amt('lenderCredit','Lender Credit (−)','-')}${calc('netComp','Net Comp')}
      ${amt('brokerComp','Broker Comp (−) (Min Ensure/TV Fee)','-')}${amt('thirdParty','3rd Party Services (−)','-')}${calc('tvFee','Tri Valley Processing Fee (−)')}${calc('adminFee','Admin Fee (W2) (−)')}${calc('finalComp','Final Compensation')}
      ${sec('Reimbursement')}${txt('creditPaidBy','Credit Report Paid By')}${txt('appraisalPaidBy','Appraisal Paid By')}<datalist id="lpPaidBy">${['Jana','Neetha','Borrower','Lender','Company'].map(x=>`<option value="${x}">`).join('')}</datalist>${amt('creditReportFee','Credit Report Fee (Paid by LO) (+)','+')}${amt('appraisalFee','Appraisal Fee (Paid by LO) (+)','+')}${amt('voeFee','VOE (Paid by LO) (+)','+')}${amt('borrowerProcessingFee','Processing Fee Paid by Borrower (+)','+')}${calc('reimbursement','Final Reimbursement')}
      ${sec('Jana payment')}${sel('janaStatus','Jana Payment Status',MockAPI.LP_STATUSES)}${calc('netPct','Net % (75% for 1099, 100% otherwise)')}${calc('afterTax','After Tax Amount')}<label class="wide">Jana Payment Comments<textarea name="janaComments" rows="2" maxlength="2000">${esc(val('janaComments'))}</textarea></label>
      ${sec('Neetha payment')}<label>% of Payment<input name="paymentPct" type="number" min="0" max="100" step="0.001" value="${esc(val('paymentPct'))}"></label>${calc('neethaPayment','Neetha Payment')}${sel('neethaStatus','Neetha Payment Status',MockAPI.LP_STATUSES)}<label>Neetha Pay Date<input name="neethaDate" type="date" min="1990-01-01" value="${esc(val('neethaDate'))}"></label><label class="wide">Neetha Payment Comments<textarea name="neethaComments" rows="2" maxlength="2000">${esc(val('neethaComments'))}</textarea></label>
      </div><p class="adm-muted ch-note">Shaded fields are formulas and update as you type. Type deductions (−) as plain amounts; they are always subtracted.</p><div class="crm-form-foot"><button class="adm-mini">${cur?'Save changes':'Add loan payment'}</button></div></form>`;}
  function lpRecalc(f){const d=Object.fromEntries(new FormData(f)),c=lpCalc(d);
    f.querySelectorAll('[data-calc]').forEach(i=>{const k=i.dataset.calc,v=c[k];i.value=k==='netPct'?v+'%':cpMoney(v);});}
  function admLoanPayments(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Loan payments are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const years=[...new Set(MockAPI.getLoanPayments().map(p=>String(p.closingDate).slice(0,4)).filter(Boolean))].sort().reverse();
    const sel=(name,label,list)=>`<select name="${name}" aria-label="${label}"><option value="">${label}</option>${list.map(x=>`<option ${String(A[name])===String(x)?'selected':''}>${esc(x)}</option>`).join('')}${BLANK_OPT(A[name])}</select>`;
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="admLoanPayFilters" onsubmit="return false"><label class="adm-search"><input name="lpQ" value="${esc(A.lpQ)}" placeholder="Search closed loan ID, name, address, comments…" aria-label="Search loan payments"></label>${sel('lpYear','Any year',years)}${sel('lpChannel','Any channel',MockAPI.LP_CHANNELS)}${sel('lpJana','Jana status',MockAPI.LP_STATUSES)}${sel('lpNeetha','Neetha status',MockAPI.LP_STATUSES)}</form>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="lp-edit" data-id="new">+ Add loan payment</button>${imButton('loan_payments')}<button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="closed_loan_payments">Export CSV</button></div></div>
      ${imPanel('loan_payments')}${lpForm()}<div id="lpResults">${lpRows()}</div>`;}
  async function lpDo(action,t){const id=t.dataset.id;
    const after=()=>setTimeout(()=>{const f=$('#admLoanPayForm');if(f){lpRecalc(f);f.scrollIntoView({block:'start',behavior:'smooth'});}},0);
    if(action==='lp-edit'){A.loanPayEdit=id;A.loanPayPrefill=null;paint();after();return true;}
    if(action==='lp-for-loan'){const ex=MockAPI.getLoanPayments().find(p=>p.closedLoanId===id);Object.assign(A,{tab:'loanpays',loanPayEdit:ex?ex.id:'new',loanPayPrefill:ex?null:id,lpQ:'',lpYear:'',lpChannel:'',lpJana:'',lpNeetha:''});paint();root.scrollTo({top:0,behavior:'instant'});admTop();after();return true;}
    if(action==='lp-open-loan'){Object.assign(A,{tab:'loans',clView:'list',clQ:id,clYear:'',clType:'',clPurpose:'',clLo:'',loanEdit:id,loanPrefill:null});C.lead=null;paint();setTimeout(()=>{const f=$('#admLoanForm');if(f){const o=$('#clLtvOut');if(o)o.value=clLtvPreview(f);clRatePreview(f);f.scrollIntoView({block:'start'});}},0);return true;}
    if(action==='lp-cancel'){A.loanPayEdit=null;A.loanPayPrefill=null;paint();return true;}
    if(action==='lp-del'){const p=MockAPI.getLoanPayments().find(x=>x.id===id);if(!confirm(`Delete the payment record for ${p?.address||'this closed loan'}? This cannot be undone. The closed loan is kept.`))return true;const res=await MockAPI.deleteLoanPayment(id);feedback(res&&res.ok===false?res.error:'Loan payment deleted.');if(A.loanPayEdit===id)A.loanPayEdit=null;paint();return true;}
    return false;}
  async function lpSubmit(f){const d=Object.fromEntries(new FormData(f));if(A.loanPayEdit&&A.loanPayEdit!=='new')d.id=A.loanPayEdit;
    const res=await MockAPI.saveLoanPayment(d);if(res&&res.ok===false){feedback(res.error||'Not saved.');return;}
    A.loanPayEdit=null;A.loanPayPrefill=null;feedback('Loan payment saved.');paint();}
  function lpInput(e){const el=e.target;
    const ff=el.closest('#admLoanPayFilters');if(ff&&el.name in A){A[el.name]=el.value;const r=$('#lpResults');if(r)r.innerHTML=lpRows();return true;}
    const f=el.closest('#admLoanPayForm');if(!f)return false;
    if(el.name==='closedLoanId'){if(e.type!=='change')return true;const c=MockAPI.getClosedLoans().find(x=>x.id===el.value);[['lpFirst','firstName'],['lpLast','lastName'],['lpAddr','address']].forEach(([i,k])=>{$('#'+i).value=c?c[k]||'':'';});$('#lpAmt').value=c?usd(c.loanAmount):'';return true;}
    lpRecalc(f);return false;}
  /* ======================= Admin → Import (Closed homes, Home payments, Closed loans, Loan payments, Tasks) ======================= */
  /* Columns are matched by name: case, spaces, punctuation and anything in (brackets) are ignored,
     so the Export CSV headers, the spreadsheet labels and the field names all work. */
  const IM={
    closed_homes:{title:'closed homes',tab:'closed',cols:[['leadId','Contact ID|Lead ID'],['email','Email|Lead Email'],['firstName','First Name'],['lastName','Last Name'],['newConstruction','New Construction|New Build|New Home',()=>['Yes','No']],['builder','Builder Name|Builder'],['salePrice','Sale Price|SalePrice|Purchase Price'],['address','Address'],['financing','Cash/Loan/Assumable|Financing',()=>MockAPI.CLOSED_FINANCING],['noteRate','Note Rate'],['buydown','Buydown'],['loanTerm','Loan Term','term'],['rateType','Fixed/ARM|Rate Type',()=>MockAPI.CLOSED_RATE_TYPES],['lender','Lender'],['closeDate','Close Date','date']],calc:'Year|1st Int Rate|2nd Int Rate|3rd Int Rate|4th Int Rate|rate1|rate2|rate3|rate4',need:'Contact ID, Email, or First Name / Last Name, so each row can be linked to a contact. Every other column is optional: a blank or unreadable value is left empty. Address, Sale Price, Cash/Loan/Assumable and Close Date are required when you add or edit a closed home by hand'},
    home_payments:{title:'home payments',tab:'payments',cols:[['closedHomeId','Closed Home ID'],['address','Address'],['closeDate','Close Date','date'],['grossCommission','Gross Commission $'],['grossPct','Gross Commission %'],['incentive','Commission Incentive $'],['incentivePct','Commission Incentive %'],['janaStatus','Jana-Payment Status|Jana Payment Status',()=>MockAPI.JANA_STATUSES],['janaComments','Jana-Payment Comments|Jana Payment Comments'],['taxPct','Tax %'],['neethaPct','Neetha Commission %'],['neethaCommission','Neetha Commission $'],['neethaStatus','Neetha Payment Status',()=>MockAPI.NEETHA_STATUSES],['neethaDate','Neetha Payment Date|Neetha Pay Date','date'],['neethaComments','Neetha Payment Comments']],calc:'Contact ID|Lead ID|First Name|Last Name|Purchase Price|Net Commission $|Net Commission %|After Tax Amount',need:'Closed Home ID, or the Address of the closed home'},
    closed_loans:{title:'closed loans',tab:'loans',cols:[['leadId','Contact ID|Lead ID'],['email','Email|Lead Email|Borrower Email'],['firstName','First Name'],['lastName','Last Name'],['internalLoanNo','Internal Loan Number|Internal Loan No|Loan Number'],['externalLoanNo','External Loan Number|External Loan No'],['loanOfficer','Loan Officer'],['company','Company'],['lender','Lender'],['realtor','Realtor|Relator'],['realtorPhone','Realtor Phone|Relator Phone'],['realtorEmail','Realtor Email|Realtor Email ID|Relator Email ID|Relator Email'],['state','State'],['city','City'],['county','County'],['zip','Zip Code|Zip'],['address','Property Address|Address'],['interestRate','Interest Rate|Note Rate'],['salePrice','Sale Price'],['appraisedValue','Appraised Value'],['appraisalWaiver','Appraisal Waiver|Appraisal Waived|PIW|Waiver',()=>['Yes','No']],['currentValue','Current Market Value'],['downPayment','Down Payment'],['loanAmount','Loan Amount'],['outstandingBalance','Outstanding Loan Amount|Outstanding Balance'],['miPayment','MI Payment'],['loanType','Loan Type',()=>MockAPI.LOAN_TYPES],['loanPurpose','Loan Purpose',()=>MockAPI.LOAN_PURPOSES],['occupancy','Occupancy Type|Occupancy',()=>MockAPI.OCCUPANCY_TYPES],['structure','House Structure|Structure',()=>MockAPI.HOUSE_STRUCTURES],['newConstruction','New Construction|New Build|New Home',()=>['Yes','No']],['builderName','Builder Name|Builder'],['loanTerm','Loan Term','term'],['rateType','Fixed/ARM|Rate Type|Fixed or ARM',()=>MockAPI.CLOSED_RATE_TYPES],['buydown','Buydown Type|Buydown'],['channel','NDC/Broker/Loan Factory|NDC/Broker/LF|Channel',()=>MockAPI.LOAN_CHANNELS],['compPaid','BPC/LPC Paid|BPC/LPC|Comp Paid',()=>MockAPI.COMP_PAID],['creditScoreAtClose','Credit Score as of Close Date|Credit Score at Close|Credit Score'],['closingDate','Closing/Signing Date|Closing Date|Signing Date','date'],['fundingDate','Funding Date','date'],['ltv','Current LTV|LTV']],calc:'Year|1st Int Rate|2nd Int Rate|3rd Int Rate|4th Int Rate|rate1|rate2|rate3|rate4',need:'Contact ID, or First Name and Last Name; Loan Amount; Closing/Signing Date. Zip Code, Property Address, Loan Type, House Structure, Sale Price, Appraised Value, Appraisal Waiver, New Construction, Loan Purpose, Fixed/ARM and Down Payment may be blank or unreadable in the file and are then left empty. Property Address, Zip Code, Loan Type and House Structure are required when you add or edit a loan by hand'},
    loan_payments:{title:'loan payments',tab:'loanpays',cols:[['closedLoanId','Closed Loans ID|Closed Loan ID'],['internalLoanNo','Internal Loan Number'],['address','Address|Property Address'],['closingDate','Closing/Signing Date|Closing Date','date'],['channel','NDC/Broker Channel/LF|Channel',()=>MockAPI.LP_CHANNELS],['employment','W2/1099/LF',()=>MockAPI.LP_EMPLOYMENT],['lenderComp','Broker/Lender Comp'],['uwFee','UW Fee'],['lenderCredit','Lender Credit'],['brokerComp','Broker Comp'],['thirdParty','3rd Party Services'],['creditPaidBy','Credit Report Paid By'],['appraisalPaidBy','Appraisal Paid By'],['creditReportFee','Credit Report Fee'],['appraisalFee','Appraisal Fee'],['voeFee','VOE'],['borrowerProcessingFee','Processing Fee Paid by Borrower'],['janaStatus','Jana Payment Status|Jana-Payment Status',()=>MockAPI.LP_STATUSES],['janaComments','Jana Payment Comments|Jana-Payment Comments'],['paymentPct','% of Payment|Percent of Payment','pct'],['neethaStatus','Neetha Payment Status',()=>MockAPI.LP_STATUSES],['neethaDate','Neetha Pay Date|Neetha Payment Date','date'],['neethaComments','Neetha Payment Comments']],calc:'Contact ID|Lead ID|First Name|Last Name|Loan Amount|Net Comp|Tri Valley Processing Fee|Admin Fee|Final Compensation|Final Reimbursement|Net %|Net|After Tax Amount|Neetha Payment',need:'Closed Loans ID, Internal Loan Number, or the Address of the closed loan; NDC/Broker Channel/LF; W2/1099/LF'},
    realtor_partners:{title:'realtor partners',tab:'partners',cols:[['name','Name|Partner|Realtor|Agent|Realtor Name|Agent Name'],['state','State'],['listReports','ListReports Accepted|ListReports|List Reports|List Reports Accepted'],['active','Active|Status'],['lastContacted','Last Contacted|Last Contact|Contacted','date'],['comments','Comments|Notes|Comment']],calc:'',need:'Name'},
    tasks:{title:'tasks',tab:'tasks',cols:[['id','ID|Task ID'],['task','Task|Description'],['description','Task Description|Details|Task Details|Notes'],['owner','Owner',()=>null],['subOwner','Sub-owner|Sub Owner'],['priority','Priority',()=>MockAPI.TASK_PRIORITIES],['frequency','Frequency',()=>MockAPI.TASK_FREQUENCIES],['status','Status',()=>MockAPI.TASK_STATUSES],['dueDate','Due Date|Due','date'],['category','Category',()=>MockAPI.TASK_CATEGORIES],['leadId','Contact ID|Lead ID'],['contact','Contact|Contact Name|Client|Client / Lead|Lead|Lead Name']],calc:'createdAt|updatedAt|leadName|Created|Updated',need:'Task'}
  };
  const imNorm=h=>String(h||'').replace(/\([^)]*\)?/g,'').toLowerCase().replace(/[^a-z0-9%$]/g,'').replace(/[%$]$/,m=>m==='%'?'pct':'amt').replace(/[%$]/g,'');
  /* A real CSV reader: quoted commas, quotes and line breaks inside cells. */
  function imCsv(text){const s=String(text||'').replace(/^﻿/,''),rows=[];let row=[],cell='',q=false;
    for(let i=0;i<s.length;i++){const ch=s[i];if(q){if(ch==='"'){if(s[i+1]==='"'){cell+='"';i++;}else q=false;}else cell+=ch;}
      else if(ch==='"')q=true;else if(ch===','){row.push(cell);cell='';}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&s[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=ch;}
    if(cell!==''||row.length){row.push(cell);rows.push(row);}
    return rows;}
  async function imGrid(file){if(file.name.toLowerCase().endsWith('.csv'))return imCsv(await file.text());
    const XLSX=await loadSheet(),book=XLSX.read(await file.arrayBuffer(),{type:'array'}),sheet=book.Sheets[book.SheetNames[0]];
    return sheet?XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false}):[];}
  /* Records from a grid: names across the first row (one record per row), or, for sheets laid out
     like the payments workbook, names down the first column (one record per column). */
  const imNote=v=>/^(formula|link to .*)$/i.test(String(v??'').trim());
  function imRecords(grid,across){const g=grid.map(r=>r.map(c=>imNote(c)?'':c)),out=[];
    if(across){const head=(g[0]||[]).map(String);g.slice(1).forEach((r,i)=>{if(r.some(c=>String(c).trim()))out.push({__label:i+2,...Object.fromEntries(head.map((h,j)=>[h||'__EMPTY'+j,r[j]??'']))});});return out;}
    const width=Math.max(0,...g.map(r=>r.length)),col=n=>{let s='';for(n++;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
    for(let j=1;j<width;j++){const rec={__label:'Column '+col(j)};let any=false;g.forEach((r,i)=>{const h=String(r[0]??'').trim()||'__EMPTY'+i,v=r[j]??'';rec[h]=v;if(String(v).trim())any=true;});if(any)out.push(rec);}
    return out;}
  /* Dates from CSV or Excel: 2026-11-20, 11/20/2026, 11/20/26, Nov 20 2026, or an Excel day number. */
  function imDate(v){const s=String(v??'').trim();if(!s)return '';if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);
    let m=s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);if(m){let y=+m[3];if(y<100)y+=y<70?2000:1900;return `${y}-${String(m[1]).padStart(2,'0')}-${String(m[2]).padStart(2,'0')}`;}
    if(/^\d{5}(\.\d+)?$/.test(s)){const d=new Date(Date.UTC(1899,11,30)+Math.floor(+s)*864e5);return d.toISOString().slice(0,10);}
    const t=Date.parse(s);if(!isNaN(t)){const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}return s;}
  function imMap(kind,rows){const def=IM[kind],headers=rows.length?Object.keys(rows[0]).filter(h=>h!=='__label'):[];
    const alias=new Map();def.cols.forEach(([k,names])=>[k,...names.split('|')].forEach(n=>{const x=imNorm(n);if(x&&!alias.has(x))alias.set(x,k);}));
    const calc=new Set(def.calc.split('|').map(imNorm)),used={},ignored=[],unknown=[];
    headers.forEach(h=>{const n=imNorm(h),k=alias.get(n);if(k&&!Object.values(used).includes(k))used[h]=k;else if(calc.has(n)||(n.endsWith('formula')))ignored.push(h);else if(String(h).trim()&&!/^__EMPTY/.test(h))unknown.push(h);});
    const opts=Object.fromEntries(def.cols.filter(c=>typeof c[2]==='function').map(c=>[c[0],c[2]()||null])),kinds=Object.fromEntries(def.cols.map(c=>[c[0],typeof c[2]==='string'?c[2]:'']));
    const out=rows.map((r,i)=>{const o={row:r.__label??i+2};for(const [h,k] of Object.entries(used)){let v=String(r[h]??'').trim();
        if(kinds[k]==='date')v=imDate(v);else if(kinds[k]==='term')v=v.replace(/\s*(yrs?|years?)\.?$/i,'');
        else if(kinds[k]==='pct'&&/^0?\.\d+$/.test(v))v=String(+(+v*100).toFixed(3));
        const list=opts[k];if(list&&v){const hit=list.find(x=>String(x).toLowerCase()===v.toLowerCase());if(hit)v=hit;}
        o[k]=v;}return o;}).filter(o=>Object.keys(o).some(k=>k!=='row'&&o[k]!==''));
    return {rows:out,used,ignored,unknown};}
  function imPanel(kind){const I=A.imp;if(!I||I.kind!==kind)return '';const def=IM[kind];
    if(I.phase==='pick')return `<section class="crm-panel im-panel"><header><h3>Import ${def.title}</h3><button type="button" class="adm-link" data-action="im-close">Close</button></header>
      <p>Choose a CSV or Excel file. The first row must be the column names. Columns are matched by name, so a file from <b>Export CSV</b> works as it is.</p>
      <p class="adm-muted">Needed: ${esc(def.need)}. Formula columns, and names or amounts that come from the linked record, are skipped and worked out again. A row that matches an existing record is updated; the rest are added.</p>
      <div class="im-pick"><label class="adm-mini im-file">Choose file…<input type="file" accept=".csv,.xlsx,.xls,text/csv" data-im-file="${kind}" hidden></label><button type="button" class="adm-link" data-action="im-template" data-kind="${kind}">Download a blank template</button></div>${I.error?`<p class="gr-err">${esc(I.error)}</p>`:''}</section>`;
    if(I.phase==='preview'){const m=I.map,keys=[...new Set(Object.values(m.used))],sample=m.rows.slice(0,5);
      return `<section class="crm-panel im-panel"><header><h3>Import ${def.title}: ${esc(I.file)}</h3><button type="button" class="adm-link" data-action="im-close">Cancel</button></header>
        <p><b>${m.rows.length}</b> record${m.rows.length===1?'':'s'} ready. ${keys.length} field${keys.length===1?'':'s'} matched${m.down?', reading the field names down the first column and one record per column (like your payments workbook)':''}.</p>
        <p class="im-cols">${Object.entries(m.used).map(([h,k])=>`<span class="gr-chip on" title="${esc(k)}">${esc(h)}</span>`).join('')}</p>
        ${m.ignored.length?`<p class="adm-muted">Skipped because they are formulas or come from the linked record: ${m.ignored.map(esc).join(', ')}</p>`:''}
        ${m.unknown.length?`<p class="im-warn">Not recognised, so not imported: ${m.unknown.map(esc).join(', ')}</p>`:''}
        <div class="adm-table-wrap"><table class="adm-table im-table"><thead><tr><th>${m.down?'Column':'Row'}</th>${keys.map(k=>`<th>${esc(def.cols.find(c=>c[0]===k)[1].split('|')[0])}</th>`).join('')}</tr></thead><tbody>${sample.map(r=>`<tr><td>${r.row}</td>${keys.map(k=>`<td>${esc(r[k]??'')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        ${m.rows.length>5?`<p class="adm-muted">Showing the first 5 rows.</p>`:''}
        <div class="crm-form-foot"><button type="button" class="adm-mini" data-action="im-run" ${m.rows.length?'':'disabled'}>Import ${m.rows.length} row${m.rows.length===1?'':'s'}</button></div></section>`;}
    if(I.phase==='running')return `<section class="crm-panel im-panel"><header><h3>Importing ${def.title}…</h3></header><p>${I.done} of ${I.total} rows done. Keep this page open.</p><div class="im-bar"><span style="width:${Math.round(I.done/Math.max(1,I.total)*100)}%"></span></div></section>`;
    const R=I.results,bad=R.filter(r=>!r.ok),added=R.filter(r=>r.status==='added').length,upd=R.filter(r=>r.status==='updated').length;
    return `<section class="crm-panel im-panel"><header><h3>Import finished: ${esc(I.file)}</h3><button type="button" class="adm-link" data-action="im-close">Close</button></header>
      <p><span class="gr-st">${added} added</span> <span class="gr-st test">${upd} updated</span> ${bad.length?`<span class="gr-st bad">${bad.length} not imported</span>`:''}</p>
      ${bad.length?`<div class="adm-table-wrap"><table class="adm-table im-table"><thead><tr><th>Row</th><th>Why it was not imported</th></tr></thead><tbody>${bad.slice(0,200).map(r=>`<tr><td>${r.row}</td><td class="gr-err">${esc(r.error)}</td></tr>`).join('')}</tbody></table></div>
        <div class="crm-form-foot"><button type="button" class="adm-mini ghost" data-action="im-failed">Download the rows that were not imported</button></div>`:''}</section>`;}
  async function imFile(input){const kind=input.dataset.imFile,file=input.files&&input.files[0];if(!file)return;
    try{const grid=(await imGrid(file)).filter(r=>r.some(c=>String(c??'').trim()));
      if(grid.length<2)throw new Error('That file has no rows under the column names.');
      const across=imRecords(grid,true),down=imRecords(grid,false),mA=imMap(kind,across),mD=imMap(kind,down);
      const useDown=Object.keys(mD.used).length>Object.keys(mA.used).length,raw=useDown?down:across,map=useDown?mD:mA;map.down=useDown;
      if(raw.length>2000)throw new Error(`That file has ${raw.length} rows. Import at most 2,000 at a time.`);if(!Object.keys(map.used).length)throw new Error('None of the column names were recognised. Download the blank template to see the names to use.');
      A.imp={kind,phase:'preview',file:file.name,map,raw};}
    catch(err){A.imp={kind,phase:'pick',error:err.message||String(err)};}
    paint();}
  async function imDo(action,t){const I=A.imp;
    if(action==='im-open'){A.imp={kind:t.dataset.kind,phase:'pick'};paint();return true;}
    if(action==='im-close'){A.imp=null;paint();return true;}
    if(action==='im-template'){const def=IM[t.dataset.kind];download(`sos-${t.dataset.kind}-template.csv`,def.cols.map(c=>{const n=c[1].split('|')[0];return /[",]/.test(n)?`"${n.replace(/"/g,'""')}"`:n;}).join(',')+'\n','text/csv');return true;}
    if(action==='im-run'&&I&&I.phase==='preview'){const rows=I.map.rows;Object.assign(I,{phase:'running',done:0,total:rows.length,results:[]});paint();
      for(let i=0;i<rows.length;i+=IM_BATCH){const res=await MockAPI.importRows(I.kind,rows.slice(i,i+IM_BATCH));
        if(!res||res.ok===false){rows.slice(i,i+IM_BATCH).forEach(r=>I.results.push({row:r.row,ok:false,error:(res&&res.error)||'The database did not answer.'}));}
        else I.results.push(...res.results);
        I.done=Math.min(rows.length,i+IM_BATCH);const box=$('.im-panel');if(box)box.outerHTML=imPanel(I.kind);}
      await MockAPI.reload();I.phase='done';const bad=I.results.filter(r=>!r.ok).length;feedback(`Import finished: ${I.results.length-bad} saved${bad?`, ${bad} not imported`:''}.`);paint();return true;}
    if(action==='im-failed'&&I){const bad=new Map(I.results.filter(r=>!r.ok).map(r=>[r.row,r.error]));const rows=I.raw.map((r,i)=>({row:r.__label??i+2,r})).filter(x=>bad.has(x.row)).map(x=>{const o={...x.r};delete o.__label;Object.keys(o).forEach(k=>{if(/^__EMPTY/.test(k))delete o[k];});return {Row:x.row,...o,'Import error':bad.get(x.row)};});
      download(`sos-${I.kind}-not-imported.csv`,toCSV(rows),'text/csv');return true;}
    return false;}
  /* A few rows per request keeps each request well inside Cloudflare's database limits. */
  const IM_BATCH=4;
  const imButton=kind=>`<button type="button" class="adm-mini ghost" data-action="im-open" data-kind="${kind}">Import</button>`;
  /* ======================= Admin → Price changes (active Trestle listings) ======================= */
  /* Trestle keeps OriginalListPrice, PreviousListPrice and PriceChangeTimestamp on each Property.
     Last change = List Price vs Previous List Price; total change = List Price vs Original List Price. */
  const PC_ACTIVE=new Set(['Active','Coming Soon','Active Under Contract']);
  // Live site: the server reads every active valley listing with its price history (A.pcFeed). Otherwise the sample Trestle data.
  const pcLive=()=>DataPorts.mode==='database'&&MockAPI.getFeed&&MockAPI.getFeed()?.configured;
  async function pcLoad(refresh){if(A.pcLoading)return;A.pcLoading=true;const res=await MockAPI.pullPriceChanges(!!refresh);A.pcLoading=false;A.pcFeed=res&&res.ok&&res.live?res:{error:res&&res.error||'Could not read price changes from the feed.'};if(res&&res.reviews)A.pcReviews=res.reviews;A.pcFeed.at=res&&res.builtAt?new Date(res.builtAt):new Date();A.pcAllRows=false;if(state.route==='admin'&&A.tab==='prices')paint();}
  /* Data checks. A price that is 10, 100 or 1,000 times another is almost always a typo (an extra or missing digit):
     the later price is taken as the correction, unless it is the implausible one (under $50K or $10M and up). Changes are
     then worked out from the real prices. A large change that is not a clear typo is flagged "Verify price". */
  const pcPow=(a,b)=>{if(!(a>0)||!(b>0))return 0;const r=a>b?a/b:b/a;for(const p of [10,100,1000])if(Math.abs(r/p-1)<=0.03)return p;return 0;};
  const pcOdd=x=>x>=10000000||x<50000;
  function pcCheck(orig,prev,cur){const out={typo:{},notes:[],short:[]};
    if(pcPow(prev,cur)&&pcOdd(cur)&&!pcOdd(prev)){out.typo.cur=true;out.notes.push(`The current price, ${usd(cur)}, is ${pcPow(prev,cur)}× the previous price ${usd(prev)}: it may be a typo that has not been fixed yet.`);out.short.push(`Current price ${pcPow(prev,cur)}× off`);return out;}
    if(prev!==cur&&pcPow(prev,cur)){out.typo.prev=true;out.notes.push(`The previous price, ${usd(prev)}, is ${pcPow(prev,cur)}× the current price: most likely a data-entry error that was corrected.`);out.short.push(`${orig===prev?'Earlier':'Previous'} price ${pcPow(prev,cur)}× ${prev>cur?'too high':'too low'}`);}
    if(orig!==cur&&pcPow(orig,cur)&&!(orig===prev&&out.typo.prev)){out.typo.orig=true;out.notes.push(`The original price, ${usd(orig)}, is ${pcPow(orig,cur)}× the current price: most likely a data-entry error.`);out.short.push(`Original price ${pcPow(orig,cur)}× ${orig>cur?'too high':'too low'}`);}
    if(orig===prev&&out.typo.prev)out.typo.orig=true;
    return out;}
  function pcData(){const P=pcLive()?(A.pcFeed&&A.pcFeed.rows||[]):((DataPorts.trestleRecords?DataPorts.trestleRecords().Property:[])||[]);
    const lim=Number(MockAPI.flag&&MockAPI.flag('price_check_pct'))||50,pct=(a,b)=>b?Math.round((a-b)/b*10000)/100:null;
    return P.filter(p=>PC_ACTIVE.has(p.StandardStatus)).map(p=>{const cur=Number(p.ListPrice)||0,R=p.Relist||null;
      let orig=Number(p.OriginalListPrice)||cur,prev=Number(p.PreviousListPrice)||orig;
      // Relisted: measure from the earlier listing. Its original price is the true original; its last price is the
      // previous price unless the new listing has already changed price itself.
      if(R){const rOrig=Number(R.OriginalListPrice)||Number(R.ListPrice)||0,rLast=Number(R.ListPrice)||rOrig,ownChange=orig!==cur||prev!==cur;if(rOrig)orig=rOrig;if(!ownChange&&rLast)prev=rLast;}
      const chk=pcCheck(orig,prev,cur),T=chk.typo;
      // Real prices: skip the mistyped ones.
      const realPrev=T.cur?null:!T.prev?prev:!T.orig?orig:cur,realOrig=T.cur?null:!T.orig?orig:!T.prev?prev:cur;
      const raw={lastAmt:cur-prev,lastPct:pct(cur,prev),totalAmt:cur-orig,totalPct:pct(cur,orig)};
      const adj=T.cur?{lastAmt:0,lastPct:0,totalAmt:0,totalPct:0}:{lastAmt:cur-realPrev,lastPct:pct(cur,realPrev),totalAmt:cur-realOrig,totalPct:pct(cur,realOrig)};
      const typo=!!(T.cur||T.prev||T.orig),verify=!typo&&[adj.lastPct,adj.totalPct].some(x=>x!=null&&Math.abs(x)>=lim);
      if(verify){const big=Math.abs([adj.lastPct,adj.totalPct].find(x=>x!=null&&Math.abs(x)>=lim)).toFixed(0);chk.notes.push(`A ${big}% change is unusual: check the listing before relying on it.`);chk.short.push(`${big}% change`);}
      if(R)chk.short.push(`${String(R.StandardStatus||'Off market')} ${chDate(R.OffDate)} at ${usd(R.ListPrice)}`);
      if(R)chk.notes.push(`Relisted: MLS #${R.ListingId||R.ListingKey} was ${String(R.StandardStatus||'off market').toLowerCase()} on ${chDate(R.OffDate)} at ${usd(R.ListPrice)}${p.BackOnMarket?`, and the home came back on ${chDate(p.BackOnMarket)}`:''}.`);
      const check=[typo?'Likely typo':'',verify?'Verify price':'',R?'Relisted':''].filter(Boolean).join(' · ')||'OK';
      const useRaw=A.pcTypo==='raw',v=useRaw?raw:adj;
      // Public page: flagged listings wait for an admin to show them; any listing can be hidden. A decision holds for these prices only.
      const sig=[Number(p.OriginalListPrice)||0,Number(p.PreviousListPrice)||0,cur,(R&&R.ListingKey)||''].join('|'),rv=(A.pcReviews||{})[p.ListingKey],dec=rv&&rv.sig===sig?rv.decision:'';
      const pub=dec==='Rejected'?'Hidden':(typo||verify)?(dec==='Approved'?'Shown':'Waiting'):'Shown';
      return {key:p.ListingKey,mls:p.ListingId||p.ListingKey,address:p.UnparsedAddress||'',city:p.City||'',status:p.StatusLabel||p.StandardStatus,orig,prev,cur,
        ...v,raw,adj,typo,verify,typoAt:T,relist:R,sig,dec,pub,review:rv&&rv.sig===sig?rv:null,back:p.BackOnMarket||'',check,notes:chk.notes,short:chk.short,changedAt:p.PriceChangeTimestamp||(R?p.BackOnMarket||'':''),dom:p.DaysOnMarket,agent:p.ListAgentFullName||'',
        changed:useRaw?(cur!==orig||cur!==prev):(adj.lastAmt!==0||adj.totalAmt!==0||typo)};});}
  /* One filter box per column. Text columns: contains. Number, money, % and date columns also take
     >500000, <=-5, =0, 300000-400000 (or "to"), 2026-12-01..2026-12-10; anything else is a "contains" match. */
  const PC_COLS=[['mls','MLS #','text'],['address','Address','text'],['city','City','text'],['status','Status','pick'],['check','Data Check','pick'],['orig','Original List Price','num'],['prev','Previous List Price','num'],['cur','Current List Price','num'],['lastAmt','Last Change $','num'],['lastPct','Last Change %','num'],['totalAmt','Total Change $','num'],['totalPct','Total Change %','num'],['changedAt','Price Change Date','date'],['dom','Days on Market','num'],['agent','Listing Agent','text']];
  function pcMatch(type,val,f){f=String(f||'').trim();if(!f)return true;
    if(type==='pick')return String(val||'')===f;
    if(type==='date'){const v=String(val||'').slice(0,10),d='(\\d{4}-\\d{2}(?:-\\d{2})?)';let m;
      if((m=f.match(new RegExp('^'+d+'\\s*(?:\\.\\.|to)\\s*'+d+'$','i'))))return v&&v>=m[1]&&v.slice(0,m[2].length)<=m[2];
      if((m=f.match(new RegExp('^(>=|<=|>|<|=)\\s*'+d+'$')))){const x=m[2],w=v.slice(0,x.length);return v&&(m[1]==='>'?w>x:m[1]==='<'?w<x:m[1]==='>='?w>=x:m[1]==='<='?w<=x:w===x);}
      return v.includes(f);}
    if(type==='num'){const clean=x=>x.replace(/[$,%\s]/g,''),g=clean(f),n='(-?\\d+(?:\\.\\d+)?)';let m;const x=val==null||val===''?null:Number(val);
      if((m=g.match(new RegExp('^'+n+'(?:-|to|\\.\\.)'+n+'$','i'))))return x!=null&&x>=Math.min(+m[1],+m[2])&&x<=Math.max(+m[1],+m[2]);
      if((m=g.match(new RegExp('^(>=|<=|>|<|=)'+n+'$')))){if(x==null)return false;const y=+m[2];return m[1]==='>'?x>y:m[1]==='<'?x<y:m[1]==='>='?x>=y:m[1]==='<='?x<=y:x===y;}
      return x!=null&&String(x).includes(g);}
    return String(val||'').toLowerCase().includes(f.toLowerCase());}
  const pcColOn=()=>Object.values(A.pcCol||{}).filter(v=>String(v).trim()).length;
  function pcFiltered(){const q=A.pcQ.toLowerCase(),cf=A.pcCol||{};return pcData().filter(r=>(A.pcAll||r.changed)&&(A.pcTypo!=='hide'||!(r.typo||r.verify))&&(A.pcTypo!=='only'||r.typo||r.verify)&&(A.pcTypo!=='relist'||r.relist)&&(A.pcTypo!=='review'||(r.pub==='Waiting'&&(r.adj.lastAmt||r.adj.totalAmt)))&&(A.pcTypo!=='hidden'||r.pub==='Hidden')&&(!A.pcDir||(A.pcDir==='down'?r.totalAmt<0:r.totalAmt>0))&&(!A.pcCity||r.city===A.pcCity)&&(!q||[r.mls,r.key,r.address,r.city,r.agent].join(' ').toLowerCase().includes(q))
      &&PC_COLS.every(([k,,t])=>k==='check'&&cf[k]?String(r.check).includes(cf[k]):pcMatch(t,r[k],cf[k])));}
  /* Public page controls in the Data Check cell. */
  function pcReviewCell(r){if(!r.changed)return '';if(!r.adj.lastAmt&&!r.adj.totalAmt)return `<div class="pc-rev"><span>No real price change, so not on the public page</span></div>`;const b=(d,l,cls='')=>`<button type="button" class="adm-mini ${cls}" data-action="pc-review" data-key="${esc(r.key)}" data-sig="${esc(r.sig)}" data-d="${d}">${l}</button>`;
    const by=r.review?` title="${esc(r.review.by)} · ${esc(new Date(r.review.at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}"`:'';
    if(r.pub==='Waiting')return `<div class="pc-rev wait"><span>Not on the public page until reviewed</span>${b('Approved','Show on site')}${b('Rejected','Keep hidden','ghost')}</div>`;
    if(r.pub==='Hidden')return `<div class="pc-rev hid"${by}><span>Hidden from the public page</span>${b('','Undo','ghost')}</div>`;
    if(r.dec==='Approved')return `<div class="pc-rev ok"${by}><span>Approved · on the public page</span>${b('Rejected','Hide','ghost')}</div>`;
    return `<div class="pc-rev ok"><button type="button" class="adm-link" data-action="pc-review" data-key="${esc(r.key)}" data-sig="${esc(r.sig)}" data-d="Rejected" title="Take this listing off the public Price Changes page">Hide from public page</button></div>`;}
  const pcAmt=n=>n===0?'<span class="adm-muted">$0</span>':`<span class="${n<0?'pc-down':'pc-up'}">${n<0?'−':'+'}${usd(Math.abs(n))}</span>`;
  const pcPct=n=>n==null?'—':n===0?'<span class="adm-muted">0%</span>':`<span class="${n<0?'pc-down':'pc-up'}">${n<0?'−':'+'}${Math.abs(n).toFixed(2)}%</span>`;
  function pcRows(){const all=pcData(),ls=pcFiltered(),cf=A.pcCol||{},base=all.filter(r=>A.pcAll||r.changed).length,ch=all.filter(r=>r.changed),real=ch.filter(r=>!r.typo&&!r.verify),down=real.filter(r=>r.totalAmt<0),up=real.filter(r=>r.totalAmt>0);
    const avg=down.length?down.reduce((t,r)=>t+r.totalPct,0)/down.length:null;
    return `<div class="ch-kpis"><div><span>ACTIVE LISTINGS COMPARED</span><b>${all.length}</b></div><div><span>WITH A PRICE CHANGE</span><b>${ch.length}</b></div><div><span>REDUCED / INCREASED</span><b>${down.length} / ${up.length}</b><small>typos and checks left out</small></div><div><span>AVERAGE REDUCTION</span><b>${avg==null?'—':Math.abs(avg).toFixed(2)+'%'}</b></div><button type="button" class="pc-kpi${A.pcTypo==='review'?' on':''}" data-action="pc-only" data-v="review"><span>WAITING FOR REVIEW</span><b>${all.filter(r=>r.pub==='Waiting'&&(r.adj.lastAmt||r.adj.totalAmt)).length}</b><small>${all.filter(r=>r.typo).length} likely typos · ${all.filter(r=>r.verify).length} to verify · hidden from the public page</small></button><button type="button" class="pc-kpi" data-action="pc-only" data-v="relist"><span>RELISTED</span><b>${all.filter(r=>r.relist).length}</b><small>withdrawn, canceled or expired, then back</small></button></div>
      ${pcCount(ls.length,base)}
      <div class="adm-table-wrap"><table class="adm-table cl-table pc-table" ${!A.pcAllRows&&ls.length>PC_FIRST?'data-partial="1"':''}><thead><tr>${PC_COLS.map(c=>`<th>${c[1]}</th>`).join('')}</tr>
      <tr class="pc-frow">${PC_COLS.map(([k,l,t])=>`<td>${t==='pick'?`<select data-pcf="${k}" aria-label="Filter ${l}"><option value="">All</option>${(k==='check'?['OK','Likely typo','Verify price','Relisted']:[...new Set(all.map(r=>r.status).filter(Boolean))].sort()).map(v=>`<option ${cf[k]===v?'selected':''}>${esc(v)}</option>`).join('')}</select>`:`<input data-pcf="${k}" value="${esc(cf[k]||'')}" placeholder="${t==='num'?'e.g. >500000':t==='date'?'e.g. >2026-12-01':'Filter'}" aria-label="Filter ${l}" autocomplete="off">`}</td>`).join('')}</tr></thead><tbody>
      ${(A.pcAllRows?ls:ls.slice(0,PC_FIRST)).map(r=>{const bad=k=>r.typoAt[k]?` pc-typo" title="Likely typo`:'',mark=k=>r.typoAt[k]?'<small class="pc-typo-tag">typo?</small>':'';return `<tr class="${r.typo?'pc-row-typo':r.verify?'pc-row-verify':''}"><td data-sort="${esc(r.mls)}"><button type="button" class="adm-link" data-action="pc-open" data-key="${esc(r.key||'')}" data-mls="${esc(r.mls||'')}" title="Open the listing details">${esc(r.mls)}</button></td><td class="cl-wide" data-sort="${esc(String(r.address||'').toLowerCase())}"><button type="button" class="adm-link pc-addr" data-action="pc-open" data-key="${esc(r.key||'')}" data-mls="${esc(r.mls||'')}" title="Open the listing details">${esc(r.address)}</button></td><td>${esc(r.city)}</td><td>${esc(r.status)}</td>
        <td data-sort="${esc(r.check)}"><span class="pc-checks" title="${esc(r.notes.join(' '))}">${r.typo?'<span class="pc-chk typo">Likely typo</span>':''}${r.verify?'<span class="pc-chk verify">Verify price</span>':''}${r.relist?`<span class="pc-chk relist">Relisted</span>`:''}${r.check==='OK'?'<span class="adm-muted">—</span>':''}</span>${r.short.length?`<small class="pc-why" title="${esc(r.notes.join(' '))}">${esc(r.short.join(' · '))}</small>`:''}${pcReviewCell(r)}</td>
        <td data-sort="${r.orig}" class="cl-num${bad('orig')}">${usd(r.orig)}${mark('orig')}${r.relist?`<small class="adm-muted ch-id">earlier MLS #${esc(r.relist.ListingId||'')}</small>`:''}</td><td data-sort="${r.prev}" class="cl-num${bad('prev')}">${usd(r.prev)}${mark('prev')}${r.relist&&r.prev===Number(r.relist.ListPrice)?`<small class="adm-muted ch-id">${esc(String(r.relist.StandardStatus||'').toLowerCase())} ${esc(chDate(r.relist.OffDate))}</small>`:''}</td><td data-sort="${r.cur}" class="cl-num${bad('cur')}"><b>${usd(r.cur)}</b>${mark('cur')}</td>
        <td data-sort="${r.lastAmt}" class="cl-num">${pcAmt(r.lastAmt)}</td><td data-sort="${r.lastPct??''}" class="cl-num">${pcPct(r.lastPct)}</td><td data-sort="${r.totalAmt}" class="cl-num">${pcAmt(r.totalAmt)}</td><td data-sort="${r.totalPct??''}" class="cl-num">${pcPct(r.totalPct)}</td>
        <td data-sort="${esc(r.changedAt)}">${r.changedAt?esc(chDate(r.changedAt.slice(0,10))):'—'}</td><td data-sort="${r.dom??''}">${r.dom??'—'}</td><td>${esc(r.agent||'—')}</td></tr>`;}).join('')||`<tr><td colspan="15" class="adm-empty">${ch.length?'No price changes match these filters.':'None of the active listings has changed price.'}</td></tr>`}
      </tbody></table></div>${!A.pcAllRows&&ls.length>PC_FIRST?`<p class="pc-more"><button type="button" class="adm-mini ghost" data-action="pc-allrows">Show all ${ls.length.toLocaleString()} rows</button> <span class="adm-muted">The first ${PC_FIRST} are shown so the page opens fast. Search, filters and Export CSV use every row; sorting a column shows them all.</span></p>`:''}${pcCount(ls.length,base)}`;}
  /* Price Changes draws the first 300 rows (5,000+ rows took several seconds); sorting a column draws them all first. */
  const PC_FIRST=300;
  function pcCount(n,base){const f=pcColOn();return `<div class="pc-count"><b>${n.toLocaleString()}</b> of ${base.toLocaleString()} listings shown${f?` · ${f} column filter${f===1?'':'s'} on <button type="button" class="adm-link" data-action="pc-clear-cols">Clear column filters</button>`:''}</div>`;}
  function admPrices(){const live=pcLive();
    if(!live&&!A.pcReviews&&!A.pcRevAsked){A.pcRevAsked=true;MockAPI.publicPriceChanges().then(res=>{A.pcReviews=Object.fromEntries(Object.entries(res&&res.decisions||{}).map(([k,v])=>[k,{...v,by:'',at:''}]));if(A.tab==='prices')paint();});}
    const cities=[...new Set(pcData().map(r=>r.city).filter(Boolean))].sort();
    if(live&&!A.pcFeed){if(!A.pcLoading)setTimeout(()=>pcLoad(A.pcRefresh),0);const rf=A.pcRefresh;A.pcRefresh=false;return `<p class="crm-empty big">${rf?'Reading price changes from the Trestle feed now (about 10 seconds)…':'Loading price changes…'}</p>`;}
    if(live&&A.pcFeed.error)return `<p class="crm-empty big">${esc(A.pcFeed.error)} <button type="button" class="adm-link" data-action="pc-refresh">Try again</button></p>`;
    const F=A.pcFeed||{};
    return `<p class="adm-muted pc-src">${live?`Compared from the Trestle feed: ${F.onlyChanged?`${F.total.toLocaleString()} active Las Vegas Valley listings with a price change on record`:`${F.total.toLocaleString()} active Las Vegas Valley listings`}${F.capped?` (the ${F.rows.length.toLocaleString()} most recent are shown)`:''}. <b>Calculated ${esc(F.at.toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}</b> (the report is rebuilt every night at 3 AM) <button type="button" class="adm-link" data-action="pc-refresh">Refresh now</button>`:'Compared from the sample Trestle data. Once the live Trestle feed is connected, the same report uses the real listings.'} Active, Coming Soon and Active Under Contract listings are included. Last change compares the current List Price with the Previous List Price; total change compares it with the Original List Price. <b>Likely typo</b>: a price 10, 100 or 1,000 times another (an extra or missing digit); changes are then worked out from the real prices. <b>Verify price</b>: a change of ${esc(String(Number(MockAPI.flag&&MockAPI.flag('price_check_pct'))||50))}% or more. <b>Relisted</b>: the same address was withdrawn, canceled or expired in the last ${esc(String(F.relistDays||Number(MockAPI.flag&&MockAPI.flag('relist_days'))||180))} days, so the change is measured from the earlier listing.${F.relistError?` <span class="auth-error">${esc(F.relistError)}</span>`:''}</p>
      <div class="crm-top"><form class="adm-filters crm-filters" id="admPriceFilters" onsubmit="return false"><label class="adm-search"><input name="pcQ" value="${esc(A.pcQ)}" placeholder="Search MLS #, address, city, agent…" aria-label="Search price changes"></label>
        <select name="pcDir" aria-label="Direction"><option value="">Reductions and increases</option><option value="down" ${A.pcDir==='down'?'selected':''}>Reductions only</option><option value="up" ${A.pcDir==='up'?'selected':''}>Increases only</option></select>
        <select name="pcCity" aria-label="City"><option value="">Any city</option>${cities.map(c=>`<option ${A.pcCity===c?'selected':''}>${esc(c)}</option>`).join('')}</select>
        <select name="pcTypo" aria-label="Data check"><option value="">Changes adjusted for typos</option><option value="raw" ${A.pcTypo==='raw'?'selected':''}>Prices as entered (no adjusting)</option><option value="hide" ${A.pcTypo==='hide'?'selected':''}>Hide likely typos and checks</option><option value="only" ${A.pcTypo==='only'?'selected':''}>Only likely typos and checks</option><option value="relist" ${A.pcTypo==='relist'?'selected':''}>Only relisted</option><option value="review" ${A.pcTypo==='review'?'selected':''}>Waiting for review (not on the public page)</option><option value="hidden" ${A.pcTypo==='hidden'?'selected':''}>Hidden from the public page</option></select>
        <label class="pc-all"><input type="checkbox" name="pcAll" ${A.pcAll?'checked':''}> Show unchanged listings too</label></form>
        <div class="crm-top-actions"><button type="button" class="adm-mini ghost" data-action="pc-export">Export CSV</button></div></div>
      <div id="pcResults">${pcRows()}</div>`;}
  function pcInput(e){const el=e.target;
    if(el.dataset&&el.dataset.pcf&&el.closest('#pcResults')){const k=el.dataset.pcf;A.pcCol=A.pcCol||{};if((A.pcCol[k]||'')===el.value)return true;A.pcCol[k]=el.value;
      const pos=el.selectionStart,r=$('#pcResults');if(!r)return true;r.innerHTML=pcRows();
      const back=()=>{const box=r.querySelector(`[data-pcf="${k}"]`);if(box&&document.activeElement!==box){box.focus();if(pos!=null&&box.setSelectionRange)try{box.setSelectionRange(pos,pos);}catch{}}};
      back();requestAnimationFrame(()=>requestAnimationFrame(back));return true;}
    if(!el.closest('#admPriceFilters')||!(el.name in A))return false;A[el.name]=el.type==='checkbox'?el.checked:el.value;const r=$('#pcResults');if(r)r.innerHTML=pcRows();return true;}
  async function pcDo(action,t){if(action==='pc-open'){/* Listing details: from the homes already loaded, else looked up in the MLS feed. Back returns here. */
      t.disabled=true;let home=null;try{home=await resolveListing(t.dataset.key,t.dataset.mls);}finally{t.disabled=false;}
      if(!home){feedback(`Listing ${t.dataset.mls||t.dataset.key} is not in the MLS feed any more.`);return true;}open('property-detail',{id:home.id});return true;}
    if(action==='pc-review'){t.disabled=true;const res=await MockAPI.priceReview(t.dataset.key,t.dataset.d,t.dataset.sig);if(!res||res.ok===false){t.disabled=false;feedback(res&&res.error||'Not saved.');return true;}A.pcReviews=res.reviews||{};const r=$('#pcResults');if(r)r.innerHTML=pcRows();feedback(t.dataset.d==='Approved'?'Shown on the public Price Changes page.':t.dataset.d==='Rejected'?'Hidden from the public Price Changes page.':'Back to the standard rule.');return true;}if(action==='pc-only'){A.pcTypo=A.pcTypo===t.dataset.v?'':t.dataset.v;paint();return true;}if(action==='pc-clear-cols'){A.pcCol={};const r=$('#pcResults');if(r)r.innerHTML=pcRows();return true;}if(action==='pc-refresh'){A.pcFeed=null;A.pcRefresh=true;paint();return true;}if(action==='pc-allrows'){A.pcAllRows=true;const r=$('#pcResults');if(r)r.innerHTML=pcRows();return true;}if(action!=='pc-export')return false;const rows=pcFiltered().map(r=>({'MLS #':r.mls,'Listing Key':r.key,'Address':r.address,'City':r.city,'Status':r.status,'Original List Price':r.orig,'Previous List Price':r.prev,'Current List Price':r.cur,'Data Check':r.check,'Data Check Notes':r.notes.join(' '),'Last Change $':r.lastAmt,'Last Change %':r.lastPct,'Total Change $':r.totalAmt,'Total Change %':r.totalPct,'Last Change $ (as entered)':r.raw.lastAmt,'Total Change $ (as entered)':r.raw.totalAmt,'Relisted From MLS #':r.relist?r.relist.ListingId:'','Earlier Listing Status':r.relist?r.relist.StandardStatus:'','Earlier Listing Off Market':r.relist?r.relist.OffDate:'','Price Change Date':r.changedAt.slice(0,10),'Days on Market':r.dom,'Listing Agent':r.agent}));
    download('sos-price-changes.csv',toCSV(rows),'text/csv');feedback(`Exported ${rows.length} listings.`);return true;}
  /* ======================= Public: Price Changes (Buy / Investors menus) =======================
     Rows come from the server (prices.public): listings flagged as a likely typo or "verify price" are left out until an
     admin shows them, and hidden ones are left out. Without the live feed, the sample data goes through the same rules. */
  function pcpSampleRows(decisions){const lim=Number(MockAPI.flag&&MockAPI.flag('price_check_pct'))||50,pct=(a,b)=>b?Math.round((a-b)/b*10000)/100:null;
    const P=((DataPorts.trestleRecords?DataPorts.trestleRecords().Property:[])||[]).filter(p=>PC_ACTIVE.has(p.StandardStatus));
    return P.map(p=>{const cur=Number(p.ListPrice)||0,R=p.Relist||null;let orig=Number(p.OriginalListPrice)||cur,prev=Number(p.PreviousListPrice)||orig;
      if(R){const ro=Number(R.OriginalListPrice)||Number(R.ListPrice)||0,rl=Number(R.ListPrice)||ro,own=orig!==cur||prev!==cur;if(ro)orig=ro;if(!own&&rl)prev=rl;}
      const T=pcCheck(orig,prev,cur).typo,rp=T.cur?cur:!T.prev?prev:!T.orig?orig:cur,ro=T.cur?cur:!T.orig?orig:!T.prev?prev:cur;
      const adj={lastAmt:cur-rp,lastPct:pct(cur,rp),totalAmt:cur-ro,totalPct:pct(cur,ro)},typo=!!(T.cur||T.prev||T.orig),verify=!typo&&[adj.lastPct,adj.totalPct].some(x=>x!=null&&Math.abs(x)>=lim);
      const sig=[Number(p.OriginalListPrice)||0,Number(p.PreviousListPrice)||0,cur,(R&&R.ListingKey)||''].join('|'),d=(decisions||{})[p.ListingKey],dec=d&&d.sig===sig?d.decision:'';
      const shown=dec==='Rejected'?false:(typo||verify)?dec==='Approved':true;if(!shown||!(adj.lastAmt||adj.totalAmt))return null;
      return {key:p.ListingKey,mls:p.ListingId||p.ListingKey,address:p.UnparsedAddress||'',city:p.City||'',status:p.StandardStatus,orig:ro,prev:rp,cur,...adj,changedAt:String(p.PriceChangeTimestamp||p.BackOnMarket||'').slice(0,10),dom:p.DaysOnMarket??null,relist:R?{status:R.StandardStatus,offDate:R.OffDate,price:R.ListPrice}:null};}).filter(Boolean);}
  function pcpRows(){const D=state.pcPub;if(!D||D.ok===false)return [];return D.live?D.rows||[]:pcpSampleRows(D.decisions);}
  function pcpFiltered(){const q=String(state.pcpQ||'').toLowerCase().trim(),dir=state.pcpDir||'down',city=state.pcpCity||'',sort=state.pcpSort||'recent';
    const ls=pcpRows().filter(r=>(!dir||(dir==='down'?r.totalAmt<0||r.lastAmt<0:r.totalAmt>0||r.lastAmt>0))&&(!city||r.city===city)&&(!q||[r.address,r.city,r.mls].join(' ').toLowerCase().includes(q)));
    const by={recent:(a,b)=>String(b.changedAt).localeCompare(String(a.changedAt)),pct:(a,b)=>(a.totalPct??0)-(b.totalPct??0),amt:(a,b)=>a.totalAmt-b.totalAmt,price:(a,b)=>a.cur-b.cur,'price-desc':(a,b)=>b.cur-a.cur};
    return ls.sort(by[sort]||by.recent);}
  const pcpChange=(amt,p)=>!amt?'<span class="asl-muted">No change</span>':`<b class="${amt<0?'pcp-down':'pcp-up'}">${amt<0?'−':'+'}${usd(Math.abs(amt))}</b><small>${p==null?'':(amt<0?'−':'+')+Math.abs(p).toFixed(1)+'%'}</small>`;
  function priceChangesView(){
    if(!state.pcPub){if(!state.pcPubLoading){state.pcPubLoading=true;MockAPI.publicPriceChanges().then(res=>{state.pcPubLoading=false;state.pcPub=res||{ok:false};if(state.route==='price-changes')paint();});}
      return `${heading('price-changes')}<p class="asl-empty">Reading the latest price changes…</p>`;}
    if(state.pcPub.ok===false)return `${heading('price-changes')}<p class="asl-empty">${esc(state.pcPub.error||'Price changes are not available right now.')} <button type="button" class="adm-link" data-action="pcp-reload">Try again</button></p>`;
    const all=pcpRows(),ls=pcpFiltered(),n=state.pcpN||50,downs=all.filter(r=>r.totalAmt<0),ups=all.filter(r=>r.totalAmt>0),cities=[...new Set(all.map(r=>r.city).filter(Boolean))].sort();
    const avg=downs.length?downs.reduce((t,r)=>t+(r.totalPct||0),0)/downs.length:null,big=downs.slice().sort((a,b)=>a.totalAmt-b.totalAmt)[0];
    const sel=(name,label,opts,cur)=>`<label class="pcp-f"><span>${label}</span><select name="${name}">${opts.map(([v,l])=>`<option value="${esc(v)}" ${String(cur)===String(v)?'selected':''}>${esc(l)}</option>`).join('')}</select></label>`;
    return `${heading('price-changes')}
    <div class="asl-kpis"><div><span>PRICE REDUCTIONS</span><b>${downs.length.toLocaleString()}</b></div><div><span>AVERAGE REDUCTION</span><b>${avg==null?'—':Math.abs(avg).toFixed(1)+'%'}</b></div><div><span>BIGGEST REDUCTION</span><b>${big?usd(Math.abs(big.totalAmt)):'—'}</b></div><div><span>PRICE INCREASES</span><b>${ups.length.toLocaleString()}</b></div></div>
    <form class="pcp-filters" id="pcpFilters" onsubmit="return false"><label class="pcp-f pcp-q"><span>Search</span><input name="pcpQ" value="${esc(state.pcpQ||'')}" placeholder="Address, city or MLS #" autocomplete="off"></label>
      ${sel('pcpDir','Show',[['down','Price reductions'],['up','Price increases'],['','Reductions and increases']],state.pcpDir??'down')}${sel('pcpCity','City',[['','All cities'],...cities.map(c=>[c,c])],state.pcpCity||'')}${sel('pcpSort','Sort by',[['recent','Most recent change'],['pct','Biggest % reduction'],['amt','Biggest $ reduction'],['price','Price: low to high'],['price-desc','Price: high to low']],state.pcpSort||'recent')}</form>
    <p class="pcp-count"><b>${ls.length.toLocaleString()}</b> ${ls.length===1?'home':'homes'}${state.pcPub.at?` · updated ${esc(new Date(state.pcPub.at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}`:''}</p>
    <div class="asl-wrap"><table class="asl-table pcp-table"><thead><tr><th scope="col">Property</th><th scope="col">Status</th><th scope="col">Original price</th><th scope="col">Previous price</th><th scope="col">Current price</th><th scope="col">Last change</th><th scope="col">Total change</th><th scope="col">Changed</th><th scope="col">Days on market</th></tr></thead><tbody>
    ${ls.slice(0,n).map(r=>`<tr><td><button type="button" class="pcp-home" data-property="${esc(r.key)}"><b>${esc(r.address)}</b><small>${esc(r.city)} · MLS #${esc(r.mls)}</small>${r.relist?`<small class="pcp-relist" title="This home was ${esc(String(r.relist.status||'off market').toLowerCase())} on ${esc(chDate(r.relist.offDate))} at ${usd(r.relist.price)} and has come back on the market.">Relisted · was ${esc(String(r.relist.status||'off market').toLowerCase())} ${esc(chDate(r.relist.offDate))}</small>`:''}</button></td>
      <td data-label="Status">${esc(r.status)}</td><td data-label="Original price">${usd(r.orig)}</td><td data-label="Previous price">${usd(r.prev)}</td><td data-label="Current price"><b>${usd(r.cur)}</b></td>
      <td data-label="Last change">${pcpChange(r.lastAmt,r.lastPct)}</td><td data-label="Total change">${pcpChange(r.totalAmt,r.totalPct)}</td><td data-label="Changed">${r.changedAt?esc(chDate(r.changedAt)):'—'}</td><td data-label="Days on market">${r.dom??'—'}</td></tr>`).join('')||`<tr><td colspan="9" class="asl-empty">No homes match these filters.</td></tr>`}
    </tbody></table></div>${ls.length>n?`<div class="pcp-more"><button type="button" class="studio-btn secondary" data-action="pcp-more">Show ${Math.min(50,ls.length-n)} more</button></div>`:''}
    <p class="asl-note">Prices come from the Las Vegas Valley MLS and can change at any time. Total change compares today’s price with the first price the home was listed at${all.some(r=>r.relist)?', including an earlier listing when the home was withdrawn and relisted':''}. Price changes that look like data-entry errors are checked before they appear here. Want to know if a reduced home is a good buy? <button type="button" class="adm-link" data-go="contact">Ask Janardhan</button></p>`;}
  function pcpInput(e){const f=e.target.closest&&e.target.closest('#pcpFilters');if(!f||!e.target.name)return false;if(e.type==='change'&&e.target.name==='pcpQ')return true;
    state[e.target.name]=e.target.value;state.pcpN=50;const name=e.target.name,pos=e.target.selectionStart;paint();const el=$(`#pcpFilters [name="${name}"]`);if(el&&name==='pcpQ'){el.focus();try{el.setSelectionRange(pos,pos);}catch{}}return true;}
  /* ======================= Turnkey rentals (admin review + public Investors page) ======================= */
  /* Same maths as rentalMetrics in rentals.js. */
  function trCalc({rent,price,sqft,taxAnnual,hoaMonthly,leaseEnd}){const r2=x=>x==null||!isFinite(x)?null:Math.round(x*100)/100;
    if(!rent)return {annualRent:null,rentPerSqft:null,pricePerSqft:price&&sqft?r2(price/sqft):null,grossYield:null,rentToPrice:null,grm:null,netYield:null,monthsLeft:null};
    const annual=rent*12,ml=leaseEnd&&/^\d{4}-\d{2}-\d{2}$/.test(leaseEnd)?Math.max(0,Math.round((new Date(leaseEnd+'T12:00:00Z')-new Date())/(30.44*864e5))):null;
    return {annualRent:r2(annual),rentPerSqft:sqft?r2(rent/sqft):null,pricePerSqft:price&&sqft?r2(price/sqft):null,grossYield:price?r2(annual/price*100):null,rentToPrice:price?r2(rent/price*100):null,grm:price?r2(price/annual):null,netYield:price?r2((annual-(taxAnnual||0)-(hoaMonthly||0)*12)/price*100):null,monthsLeft:ml};}
  const trPct=n=>n==null?'—':n.toFixed(2)+'%',trMoney2=n=>n==null?'—':'$'+Number(n).toFixed(2);
  const trLease=(end,ml)=>end?`${esc(chDate(end))}${ml!=null?`<small>${ml===0?'ending now':ml+' month'+(ml===1?'':'s')+' left'}</small>`:''}`:'<span class="adm-muted">Not stated</span>';
  /* ---- Admin ---- */
  const TR_ST=['New','Posted','Posted automatically','Not a rental','Removed','Off market'];
  function trFiltered(){const q=A.trQ.toLowerCase();return MockAPI.getRentals().filter(r=>(A.trSt==='all'||(A.trSt==='open'?!['Not a rental','Removed','Off market'].includes(r.status):r.status===A.trSt))&&(!A.trConf||r.confidence===A.trConf)&&(!q||[r.mls,r.listingKey,r.address,r.city,r.snippet,r.notes].join(' ').toLowerCase().includes(q)));}
  function trRows(){const ls=trFiltered(),all=MockAPI.getRentals(),open=all.filter(r=>!['Not a rental','Removed','Off market'].includes(r.status));
    const posted=all.filter(r=>/^Posted/.test(r.status)),y=open.filter(r=>r.grossYield!=null);
    const conf=c=>`<span class="gr-st ${c==='High'?'':c==='Medium'?'test':'skip'}">${esc(c)}</span>`;
    const st=s=>`<span class="gr-st ${/^Posted/.test(s)?'':s==='New'?'test':'skip'}">${esc(s)}</span>`;
    const aiCell=r=>r.ai?`<span class="tr-ai ${r.ai.leased?'yes':'no'}">${r.ai.leased?'Leased':'Not leased'} · ${esc(r.ai.confidence)}</span><small>${esc(r.ai.reason||'')}</small>`:r.aiError?`<span class="gr-err" title="${esc(r.aiError)}">AI check failed</span>`:'<span class="adm-muted">—</span>';
    return `<div class="ch-kpis"><div><span>FOUND (OPEN)</span><b>${open.length}</b><small>${all.length} in all</small></div><div><span>WAITING FOR REVIEW</span><b>${all.filter(r=>r.status==='New').length}</b></div><div><span>POSTED</span><b>${posted.length}</b></div><div><span>AVERAGE GROSS YIELD</span><b>${y.length?trPct(y.reduce((t,r)=>t+r.grossYield,0)/y.length):'—'}</b></div></div>
      <div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table cl-table tr-table"><thead><tr><th>MLS #</th><th>Address</th><th>Review</th><th>Found by</th><th>What the listing says</th><th>AI says</th><th>Monthly Rent</th><th>Lease End</th><th>List Price</th><th>Sq Ft</th><th>Rent per Sq Ft</th><th>Price per Sq Ft</th><th>Gross Yield</th><th>Rent-to-Price (1% rule)</th><th>GRM</th><th>Est. Net Yield</th><th>Tenant Pays</th><th></th></tr></thead><tbody>
      ${ls.map(r=>`<tr><td>${esc(r.mls||r.listingKey)}</td><td class="cl-wide">${esc(r.address)}<small class="adm-muted ch-id">${esc(r.city)} · ${esc(r.mlsStatus||'')}</small></td><td>${st(r.status)}</td>
        <td>${esc(r.source)}<br>${conf(r.confidence)}</td><td class="cp-note tr-snip">${esc(r.snippet||'')}</td><td class="cp-note">${aiCell(r)}</td>
        <td data-sort="${r.rent??''}" class="cl-num">${r.rent?usd(r.rent):'<span class="adm-muted">Not stated</span>'}${r.rent?`<small class="adm-muted ch-id">${r.rentOverride!=null?'entered by admin':esc(r.rentSource||'')}</small>`:''}</td>
        <td data-sort="${esc(r.leaseEnd)}">${trLease(r.leaseEnd,r.monthsLeft)}</td><td data-sort="${r.price??''}" class="cl-num">${r.price?usd(r.price):'—'}</td><td data-sort="${r.sqft??''}">${r.sqft?Number(r.sqft).toLocaleString():'—'}</td>
        <td data-sort="${r.rentPerSqft??''}" class="cl-num">${trMoney2(r.rentPerSqft)}</td><td data-sort="${r.pricePerSqft??''}" class="cl-num">${trMoney2(r.pricePerSqft)}</td><td data-sort="${r.grossYield??''}" class="cl-num">${trPct(r.grossYield)}</td><td data-sort="${r.rentToPrice??''}" class="cl-num">${trPct(r.rentToPrice)}</td>
        <td data-sort="${r.grm??''}" class="cl-num">${r.grm??'—'}</td><td data-sort="${r.netYield??''}" class="cl-num">${trPct(r.netYield)}</td><td class="cp-note">${esc(r.tenantPays||'—')}</td>
        <td class="adm-edit-col cl-nowrap">${/^Posted/.test(r.status)?`<button type="button" class="adm-mini ghost" data-action="tr-unpost" data-key="${esc(r.listingKey)}">Unpost</button>`:r.status==='Off market'?'':`<button type="button" class="adm-mini" data-action="tr-post" data-key="${esc(r.listingKey)}">Post</button>`} ${r.status!=='Not a rental'?`<button type="button" class="adm-link danger" data-action="tr-reject" data-key="${esc(r.listingKey)}">Not a rental</button>`:''} <button type="button" class="adm-link" data-action="tr-edit" data-key="${esc(r.listingKey)}">Edit</button></td></tr>
        ${A.trEdit===r.listingKey?`<tr class="tr-edit-row"><td colspan="18"><form id="admRentalForm" class="tr-form" data-key="${esc(r.listingKey)}"><label>Monthly rent<input name="rent" type="number" min="100" step="1" value="${esc(r.rent??'')}" placeholder="${r.rentDetected?'Found: '+r.rentDetected:'Not stated'}"></label><label>Lease end<input name="leaseEnd" type="date" value="${esc(r.leaseEnd||'')}"></label><label class="wide">Notes<input name="notes" maxlength="2000" value="${esc(r.notes||'')}"></label><button class="adm-btn">Save</button><button type="button" class="adm-link" data-action="tr-cancel">Cancel</button><small class="adm-muted">Found in the listing: rent ${r.rentDetected?usd(r.rentDetected)+' ('+esc(r.rentSource)+')':'not stated'}, lease end ${r.leaseEndDetected?esc(chDate(r.leaseEndDetected)):'not stated'}. What you enter here is used instead.</small></form></td></tr>`:''}`).join('')||`<tr><td colspan="18" class="adm-empty">${all.length?'No listings match these filters.':'No listings with a tenant or lease found yet. Click Scan listings now.'}</td></tr>`}
      </tbody></table></div>`;}
  function admRentals(){if(DataPorts.mode!=='database')return `<p class="crm-empty big">Turnkey rentals are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const sc=MockAPI.getRentalScan()||{},lr=sc.lastRun,feed=MockAPI.getFeed&&MockAPI.getFeed();
    const ai=sc.ai?(sc.aiAvailable?'<span class="gr-chip on">AI reading remarks: On (Cloudflare Workers AI)</span>':'<span class="gr-chip off">AI: switched on, but Workers AI is not connected to this server, so rules only</span>'):'<span class="gr-chip">AI: Off (rules only)</span>';
    return `<p class="adm-muted pc-src">Every Trestle scan (daily at 6 AM Pacific, and Scan listings now) looks for active listings that already have a tenant or lease: the MLS lease fields, wording in Public and Agent Remarks, and an AI reading of the remarks. Agent Remarks are used to find listings only and are never shown on the website. ${feed&&feed.configured?'':'The live Trestle feed is not connected yet, so the sample listings are scanned.'}</p>
      <div class="crm-top"><div class="gr-chips">${ai}<span class="gr-chip">${sc.review?'New finds wait for review':'High-confidence finds post automatically'}</span><button type="button" class="adm-link" data-action="adm-tab" data-tab="config">Settings →</button></div><div class="crm-top-actions"><button type="button" class="adm-mini" data-action="tr-scan">Scan listings now</button><button type="button" class="adm-mini ghost" data-action="tr-export">Export CSV</button></div></div>
      <p class="adm-muted gr-sched">${lr?`Last scan ${esc(new Date(lr.at).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))} (${esc(lr.source||'')}): ${lr.scanned} listings checked, ${lr.found} new, ${lr.aiChecked} read by AI${lr.errors?`, <span class="gr-err">${lr.errors} error${lr.errors===1?'':'s'}</span>`:''}.`:'Not scanned yet.'}</p>
      <div class="crm-top"><form class="adm-filters crm-filters" id="admRentalFilters" onsubmit="return false"><label class="adm-search"><input name="trQ" value="${esc(A.trQ)}" placeholder="Search MLS #, address, remarks…" aria-label="Search turnkey rentals"></label>
        <select name="trSt" aria-label="Review status">${[['open','Open (not rejected or off market)'],['all','Everything'],...TR_ST.map(s=>[s,s])].map(([v,l])=>`<option value="${esc(v)}" ${A.trSt===v?'selected':''}>${esc(l)}</option>`).join('')}</select>
        <select name="trConf" aria-label="Confidence"><option value="">Any confidence</option>${['High','Medium','Low'].map(c=>`<option ${A.trConf===c?'selected':''}>${c}</option>`).join('')}</select></form></div>
      <div id="trResults">${trRows()}</div>`;}
  async function trDo(action,t){const key=t.dataset.key;
    if(action==='tr-scan'){t.disabled=true;t.textContent='Scanning…';const res=await MockAPI.pullFeed();const r=res&&res.summary&&res.summary.extra&&res.summary.extra.rentals;
      feedback(res&&res.ok===false?res.error:r?`Scan done: ${r.scanned} listings checked, ${r.found} new turnkey rental${r.found===1?'':'s'}, ${r.aiChecked} read by AI.`:'Scan done.');await MockAPI.refresh();paint();return true;}
    if(action==='tr-post'||action==='tr-unpost'||action==='tr-reject'){const op=action.slice(3);const res=await MockAPI.rentalReview(op,key);feedback(res&&res.ok===false?res.error:op==='post'?'Posted to Investors → Turnkey rentals.':op==='unpost'?'Taken off the website.':'Marked as not a rental.');paint();return true;}
    if(action==='tr-edit'){A.trEdit=A.trEdit===key?null:key;paint();return true;}
    if(action==='tr-cancel'){A.trEdit=null;paint();return true;}
    if(action==='tr-export'){const rows=trFiltered().map(r=>({'MLS #':r.mls,'Listing Key':r.listingKey,'Address':r.address,'City':r.city,'MLS Status':r.mlsStatus,'Review':r.status,'Found By':r.source,'Confidence':r.confidence,'What the listing says':r.snippet,'AI says':r.ai?(r.ai.leased?'Leased':'Not leased')+' ('+r.ai.confidence+') '+r.ai.reason:'','Monthly Rent':r.rent,'Rent Source':r.rentOverride!=null?'Entered by admin':r.rentSource,'Lease End':r.leaseEnd,'Months Left':r.monthsLeft,'List Price':r.price,'Sq Ft':r.sqft,'Beds':r.beds,'Baths':r.baths,'Annual Rent':r.annualRent,'Rent per Sq Ft':r.rentPerSqft,'Price per Sq Ft':r.pricePerSqft,'Gross Yield %':r.grossYield,'Rent-to-Price %':r.rentToPrice,'GRM':r.grm,'Est. Net Yield %':r.netYield,'Annual Taxes':r.taxAnnual,'HOA per Month':r.hoaMonthly,'Tenant Pays':r.tenantPays,'Notes':r.notes}));
      download('sos-turnkey-rentals.csv',toCSV(rows),'text/csv');feedback(`Exported ${rows.length} listings.`);return true;}
    return false;}
  async function trSubmit(f){const res=await MockAPI.saveRental(f.dataset.key,Object.fromEntries(new FormData(f)));if(res&&res.ok===false){feedback(res.error);return;}A.trEdit=null;feedback('Saved.');paint();}
  function trInput(e){const el=e.target;if(!el.closest('#admRentalFilters')||!(el.name in A))return false;A[el.name]=el.value;const r=$('#trResults');if(r)r.innerHTML=trRows();return true;}
  /* ---- Public: Investors → Turnkey rentals ---- */
  const TR_COLS=[['grossYield','Gross yield'],['price','List price'],['rent','Monthly rent'],['rentPerSqft','Rent per sq ft'],['rentToPrice','Rent-to-price'],['grm','GRM'],['netYield','Est. net yield'],['leaseEnd','Lease ends']];
  function rentalsView(){if(invLocked())return rentalsTeaserView();const allRs=MockAPI.getRentals()||[],adm=isAdm();
    // Visitors get posted rentals only. An admin sees the posted ones, and can also look at the ones still waiting for review.
    const POSTED_R=['Posted','Posted automatically'],waiting=allRs.filter(r=>r.status==='New'),showWaiting=adm&&state.trWaiting;
    const rs=allRs.filter(r=>POSTED_R.includes(r.status)||(!adm&&!r.status)||(showWaiting&&r.status==='New'));
    const pairs=DataPorts.mode==='database'&&DataPorts.recordHomes?DataPorts.recordHomes(rs).rentals:(()=>{const byKey=new Map(rs.map(r=>[r.listingKey,r]));return MockAPI.listings.filter(h=>byKey.has(h.listingKey)).map(h=>({h,r:byKey.get(h.listingKey)}));})();
    const all=pairs.map(({h,r})=>{return {h,r,...trCalc({rent:r.rent,price:h.price,sqft:h.sqft,taxAnnual:r.taxAnnual,hoaMonthly:r.hoaMonthly,leaseEnd:r.leaseEnd}),rent:r.rent,price:h.price,leaseEnd:r.leaseEnd||''};});
    const key=state.trSort||'grossYield',dir=state.trDir||-1,city=state.trCity||'';
    const ls=all.filter(x=>!city||x.h.city===city).sort((a,b)=>{const x=a[key],y=b[key];if((x==null||x==='')&&(y==null||y===''))return 0;if(x==null||x==='')return 1;if(y==null||y==='')return -1;return (typeof x==='number'?x-y:String(x).localeCompare(String(y)))*dir;});
    const y=all.filter(x=>x.grossYield!=null),cities=[...new Set(all.map(x=>x.h.city))].sort();
    const head=TR_COLS.map(([k,l])=>`<th scope="col" aria-sort="${key===k?(dir>0?'ascending':'descending'):'none'}"><button type="button" data-action="tr-sort" data-key="${k}" class="${key===k?'on':''}">${l}<span aria-hidden="true">${key===k?(dir>0?' ▲':' ▼'):''}</span></button></th>`).join('');
    const row=x=>`<tr><td><button type="button" class="asl-home" data-property="${x.h.id}">${aslImg(x.h)}<span><b>${esc(x.h.address||x.h.name)}</b><small>${esc(x.h.city||'')}${x.h.reference?` · MLS #${esc(x.h.reference)}`:''}${showWaiting&&x.r.status==='New'?' · <em class="asl-wait">Not posted yet</em>':''}</small><small class="asl-status">${x.h.beds||'?'} bd · ${x.h.baths||'?'} ba${x.h.sqft?' · '+Number(x.h.sqft).toLocaleString()+' sq ft':''}</small></span></button></td>
      <td data-label="Gross yield"><b class="asl-rate">${trPct(x.grossYield)}</b></td><td data-label="List price">${usd(x.price)}</td><td data-label="Monthly rent">${x.rent?usd(x.rent):'Ask the agent'}</td><td data-label="Rent per sq ft">${trMoney2(x.rentPerSqft)}</td>
      <td data-label="Rent-to-price">${trPct(x.rentToPrice)}${x.rentToPrice!=null&&x.rentToPrice>=1?'<small>meets the 1% rule</small>':''}</td><td data-label="GRM">${x.grm??'—'}</td><td data-label="Est. net yield">${trPct(x.netYield)}<small>after taxes &amp; HOA</small></td>
      <td data-label="Lease ends">${trLease(x.leaseEnd,x.monthsLeft)}${x.r.tenantPays?`<small>Tenant pays: ${esc(x.r.tenantPays)}</small>`:''}</td></tr>`;
    const empty=!DATA_READY&&!all.length?'Loading…':DataPorts.mode!=='database'?'The database is not connected, so turnkey rentals cannot be loaded.':all.length?'No turnkey rentals match this city.':adm&&waiting.length&&!showWaiting?'No rentals are posted yet. Review the found ones in Admin, or show them here with the link above.':'No turnkey rentals right now. New ones are checked every morning.';
    fillPhotos(all.map(x=>x.h));
    return `${heading('rentals')}${adm?`<div class="asl-admin">Admin view · full addresses and MLS numbers. Visitors see posted rentals only, after signing the Investor Access Agreement.${waiting.length?` <b>${waiting.length.toLocaleString()}</b> found rentals are waiting for your review.`:''} ${waiting.length?`<button type="button" class="adm-link" data-action="tr-waiting">${showWaiting?'Hide':'Show'} the ones waiting for review</button> · `:''}<button type="button" class="adm-link" data-go="admin">Open Admin ↗</button></div>`:''}
    <div class="asl-kpis"><div><span>TURNKEY RENTALS</span><b>${all.length}</b></div><div><span>AVERAGE GROSS YIELD</span><b>${y.length?trPct(y.reduce((t,x)=>t+x.grossYield,0)/y.length):'—'}</b></div><div><span>BEST RENT-TO-PRICE</span><b>${y.length?trPct(Math.max(...y.map(x=>x.rentToPrice))):'—'}</b></div><div><span>AVERAGE RENT PER SQ FT</span><b>${all.filter(x=>x.rentPerSqft).length?trMoney2(all.filter(x=>x.rentPerSqft).reduce((t,x)=>t+x.rentPerSqft,0)/all.filter(x=>x.rentPerSqft).length):'—'}</b></div></div>
    <div class="asl-bar"><div class="asl-filter" role="group" aria-label="City">${[['','All cities'],...cities.map(c=>[c,c])].map(([v,l])=>`<button type="button" data-action="tr-city" data-city="${esc(v)}" class="${city===v?'on':''}" aria-pressed="${city===v}">${esc(l)}</button>`).join('')}</div></div>
    <div class="asl-wrap"><table class="asl-table tr-public"><thead><tr><th scope="col">Home</th>${head}</tr></thead><tbody>${ls.map(row).join('')||`<tr><td colspan="9" class="asl-empty">${empty}</td></tr>`}</tbody></table></div>
    <p class="tr-note">These homes are for sale with a tenant and lease already in place, found in MLS listing details. Rent and lease terms come from the listing and are not verified; confirm them with the listing agent and review the lease before you buy. Gross yield = annual rent ÷ list price. Rent-to-price = monthly rent ÷ list price (the "1% rule"). GRM = list price ÷ annual rent. Estimated net yield subtracts property taxes and HOA dues only; it leaves out insurance, repairs, vacancy and management.</p>
    <div class="asl-cta"><button type="button" data-go="contact">Talk with Janardhan about investing</button><button type="button" data-go="assumable-loans">Assumable properties</button><button type="button" data-go="calculator">Mortgage calculator</button></div>`;}
  /* ======================= Investor access: locked teasers, sign-and-unlock, admin list ======================= */
  const invLockTile=`<span class="inv-lock" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"/></svg></span>`;
  /* The unlock box: create an account / sign in, then read and sign the agreement. */
  function invUnlock(route){const inv=MockAPI.investor()||{};
    if(!inv.signedIn)return `<section class="inv-unlock"><div><h2>See the address, photos and full details</h2><p>Create a free account and sign the short Investor Access Agreement. You will then see every property on this page with its address, photos and listing details, and Janardhan can walk you through the numbers.</p></div>
      <div class="inv-actions"><button type="button" class="inv-btn" data-action="inv-start" data-route="${esc(route)}">Create a free account</button><button type="button" class="inv-link" data-action="inv-start" data-route="${esc(route)}" data-mode="in">I already have an account</button></div></section>`;
    const user=MockAPI.currentUser()||{};
    return `<section class="inv-unlock inv-sign" id="invSign"><div><h2>${inv.signedOldVersion?'The agreement has been updated':'One last step: sign the agreement'}</h2><p>${inv.signedOldVersion?'Please read the new version and sign again to keep seeing full details.':'Read the agreement below, type your full legal name and tick I agree. Full details unlock right away.'}</p></div>
      <form id="invAgreeForm" class="inv-form"><div class="inv-text" tabindex="0" aria-label="Investor Access Agreement">${esc(inv.agreement||'').replace(/\n/g,'<br>')}</div>
        <input type="hidden" name="version" value="${esc(inv.version||'')}">
        <label>Type your full legal name<input name="signedName" required autocomplete="name" maxlength="120" value="" placeholder="${esc(user.name||'First Last')}"></label>
        <label class="inv-check"><input type="checkbox" name="agree" required> I have read and agree to the Investor Access Agreement, and I am signing it electronically.</label>
        <p class="inv-err" hidden></p><button class="inv-btn">Sign and unlock details</button><small>Signed as ${esc(user.email||'')} on ${esc(new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}))}.</small></form></section>`;}
  const invTerm=m=>m?`${Math.floor(m/12)} yr${m%12?` ${m%12} mo`:''}`:'—';
  /* ======================= Assumption vs new loan comparison (and its PDF) =======================
     Settings come from Admin → Configurations → Assumable Comparison (site_flags.compare). The same rows feed the
     table on the page and the PDF, so they always match. */
  const CMP_DEF={rate:7,term:30,downPct:25,taxes:200,insurance:200,miPct:0.5,disclaimer:'Estimates for comparison only, not a loan offer.'};
  const cmpCfg=()=>({...CMP_DEF,...(((DataPorts.siteFlags&&DataPorts.siteFlags())||{}).compare||{})});
  const cmpPI=(p,r,y)=>{if(!(p>0)||!(y>0)||r==null||isNaN(r))return null;const i=r/1200,n=y*12;return i?p*i/(1-Math.pow(1+i,-n)):p/n;};
  const m2=n=>n==null||isNaN(n)?'—':(n<0?'−':'')+'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const m0=n=>n==null||isNaN(n)?'—':(n<0?'−':'')+'$'+Math.round(Math.abs(n)).toLocaleString('en-US');
  const p3=n=>rate3(n);
  /* Interest and principal over the first k payments (k capped at the loan's own length). */
  const cmpAmort=(loan,rate,years,k)=>{const pi=cmpPI(loan,rate,years),i=rate/1200,n=Math.round(years*12),m=Math.min(k,n);let bal=loan,int=0;for(let t=0;t<m;t++){const it=bal*i;int+=it;bal-=pi-it;}return {interest:int,principal:loan-Math.max(0,bal),balance:Math.max(0,bal)};};
  /* { price, balance, rate, months, taxAnnual, piti } → the two columns and the assumption's benefits, or null when a number is missing.
     piti: the seller's actual monthly payment (principal, interest, taxes, insurance, any MI). With it, taxes and insurance are
     already inside the assumption's payment; without it, the payment is estimated as P&I plus the same taxes and insurance. */
  function asCompare(x){const c=cmpCfg(),price=Number(x.price),bal=Number(x.balance),rate=x.rate==null||x.rate===''?null:Number(x.rate),months=Number(x.months);
    if(!(price>0)||!(bal>0)||rate==null||!(months>0))return null;
    const taxes=Number(x.taxAnnual)>0?Number(x.taxAnnual)/12:c.taxes,ins=c.insurance,piti=Number(x.piti)>0?Number(x.piti):null;
    const a={price,loan:bal,down:Math.max(0,price-bal),rate,years:months/12};a.pi=cmpPI(bal,rate,a.years);a.payment=piti??(a.pi+taxes+ins);a.paymentActual=!!piti;a.total=a.payment;
    const nDown=price*c.downPct/100,nLoan=price-nDown,n={price,loan:nLoan,down:nDown,rate:c.rate,years:c.term,taxes,ins};
    n.pi=cmpPI(nLoan,c.rate,c.term);n.mi=c.downPct<20&&c.miPct>0?nLoan*c.miPct/100/12:0;n.total=n.pi+taxes+ins+n.mi;
    // Building equity: how much of each payment pays down the loan.
    const am=(o,k)=>cmpAmort(o.loan,o.rate,o.years,k);
    a.int1=bal*rate/1200;a.prin1=a.pi-a.int1;n.int1=nLoan*c.rate/1200;n.prin1=n.pi-n.int1;
    a.y5=am(a,60);n.y5=am(n,60);a.y1=am(a,12);n.y1=am(n,12);
    a.totalInt=a.pi*Math.round(a.years*12)-bal;n.totalInt=n.pi*c.term*12-nLoan;
    return {a,n,cfg:c,taxesFromMls:Number(x.taxAnnual)>0,downBen:n.down-a.down,monthly:n.total-a.total,piBen:n.pi-a.pi,
      prin1Ben:a.prin1-n.prin1,prin5Ben:a.y5.principal-n.y5.principal,int5Ben:n.y5.interest-a.y5.interest,totalIntBen:n.totalInt-a.totalInt,yearsBen:c.term-a.years};}
  /* Rows: [label, assumption, new loan, assumption benefit, note, kind]. A positive benefit favors the assumption. */
  function cmpRows(r){const {a,n,cfg}=r,pctOf=(v,p)=>p?(Math.round(v/p*10000)/100)+'%':'—',yrs=v=>{const x=Math.round(v*10)/10;return x+(x===1?' yr':' yrs');},inc='Included';
    return [['Purchase price','',m0(a.price),'','List price'],
      ['Down payment %',pctOf(a.down,a.price),pctOf(n.down,n.price),'',''],
      ['Loan-to-value',pctOf(a.loan,a.price),pctOf(n.loan,n.price),'',''],
      ['Loan amount',m0(a.loan),m0(n.loan),'','Assumption: the remaining balance'],
      ['Down payment',m0(a.down),m0(n.down),m0(r.downBen),'Less cash needed at closing','diff'],
      ['Interest rate',p3(a.rate),p3(n.rate),'',`New loan: today’s ${cfg.term}-year rate`],
      ['Loan term (years)',String(Math.round(a.years*10)/10),String(n.years),'','Assumption: the remaining term'],
      ['PITI',m2(a.payment),'','',a.paymentActual?'The seller’s actual payment: principal, interest, taxes and insurance':'Estimated: P&I plus taxes and insurance (actual payment not on file)'],
      ['Monthly P&I',m2(a.pi),m2(n.pi),m2(r.piBen),'Principal and interest','diff'],
      ['Taxes',inc,m2(n.taxes),'',r.taxesFromMls?'New loan: from the MLS annual tax amount':'New loan: estimate'],
      ['Insurance',inc,m2(n.ins),'','New loan: estimate; the current amount may be lower'],
      ['Mortgage insurance',inc,n.mi?m2(n.mi):'—','',n.mi?'Down payment under 20% (approximate)':'None with 20% or more down'],
      ['Total payment',m2(a.total),m2(n.total),m2(r.monthly),a.paymentActual?'Assumption: the actual PITI':'Assumption: estimated PITI','total'],
      ['Building equity','','','','Paying down the loan','section'],
      ['Principal paid, first month',m2(a.prin1),m2(n.prin1),m2(r.prin1Ben),`Interest that month: ${m0(a.int1)} vs ${m0(n.int1)}`,'diff'],
      ['Principal paid, first year',m0(a.y1.principal),m0(n.y1.principal),m0(a.y1.principal-n.y1.principal),'','diff'],
      ['Principal paid, first 5 years',m0(a.y5.principal),m0(n.y5.principal),m0(r.prin5Ben),'More of every payment builds equity','diff'],
      ['Interest paid, first 5 years',m0(a.y5.interest),m0(n.y5.interest),m0(r.int5Ben),'Interest you do not pay','diff'],
      ['Total interest to payoff',m0(a.totalInt),m0(n.totalInt),m0(r.totalIntBen),'If paid as scheduled','diff'],
      ['Paid off in',yrs(a.years),yrs(n.years),r.yearsBen>0?yrs(r.yearsBen)+' sooner':'','','diff']];}
  const cmpSaying=r=>{const c=r.cfg,mo=r.monthly,dn=r.downBen;
    return `Assuming this loan ${mo>=0?`costs about <b>${m0(mo)} less</b>`:`costs about <b>${m0(-mo)} more</b>`} a month than a new ${c.term}-year loan at ${p3(c.rate)} with ${c.downPct}% down, and needs <b>${m0(Math.abs(dn))} ${dn>=0?'less':'more'}</b> cash down.`;};
  const cmpEquity=r=>{const {a,n}=r;return `<b>Building equity:</b> of the first payment, <b>${m0(a.prin1)}</b> goes to principal with the assumption, against ${m0(n.prin1)} on a new loan. Over 5 years that is <b>${m0(r.prin5Ben)} ${r.prin5Ben>=0?'more':'less'} principal paid</b> and ${m0(Math.abs(r.int5Ben))} ${r.int5Ben>=0?'less':'more'} interest${r.yearsBen>0?`, and the loan is paid off ${Math.round(r.yearsBen*10)/10} year${Math.round(r.yearsBen*10)/10===1?'':'s'} sooner`:''}.`;};
  /* The short cell for the tables. */
  function cmpCell(r){if(!r)return '<span class="asl-muted">—</span>';const mo=r.monthly,dn=r.downBen;
    return `<b class="${mo>=0?'asl-good':'asl-bad'}">${m0(Math.abs(mo))}/mo ${mo>=0?'less':'more'}</b><small>down ${m0(Math.abs(dn))} ${dn>=0?'less':'more'}</small><small>5-yr principal ${r.prin5Ben>=0?'+':'−'}${m0(Math.abs(r.prin5Ben))}</small>`;}
  const cmpHead=()=>{const c=cmpCfg();return `vs new ${c.term}-yr at ${p3(c.rate)}`;};
  /* The full comparison section. key: what the PDF button prints (cached until the page is drawn again). */
  state.cmpCache=state.cmpCache||new Map();
  function cmpSection(r,key,title,subtitle){if(!r)return `<section class="cmp-box"><h2>Assumption vs <em>new loan.</em></h2><p class="cmp-note">The comparison needs the list price, remaining balance, interest rate and remaining term. Ask Janardhan for the numbers.</p></section>`;
    state.cmpCache.set(key,{r,title,subtitle});const c=r.cfg;
    return `<section class="cmp-box" id="cmp-${esc(key)}"><div class="cmp-head"><h2>Assumption vs <em>new loan.</em></h2><button type="button" class="studio-btn secondary" data-action="as-pdf" data-id="${esc(key)}">Download PDF</button></div>
      <p class="cmp-say">${cmpSaying(r)}</p><p class="cmp-say cmp-eq">${cmpEquity(r)}</p>
      <div class="cmp-wrap"><table class="cmp-table"><thead><tr><th scope="col"></th><th scope="col">Assumption</th><th scope="col">New loan</th><th scope="col">Assumption benefit<small>positive = better with the assumption</small></th><th scope="col">Comments</th></tr></thead><tbody>
      ${cmpRows(r).map(([l,a,n,d,note,kind])=>kind==='section'?`<tr class="section"><th scope="row" colspan="4">${esc(l)}</th><td class="cmp-c">${esc(note)}</td></tr>`:`<tr class="${kind||''}"><th scope="row">${esc(l)}</th><td>${esc(a)}</td><td>${esc(n)}</td><td class="${d&&!d.startsWith('−')?'asl-good':d?'asl-bad':''}">${esc(d)}</td><td class="cmp-c">${esc(note)}</td></tr>`).join('')}
      </tbody></table></div><p class="cmp-note">${esc(c.disclaimer)} New loan: ${p3(c.rate)} for ${c.term} years with ${c.downPct}% down.</p></section>`;}

  /* ---------- A small PDF writer: one letter page, Helvetica, so the comparison downloads with no library ---------- */
  const pdfClean=s=>String(s??'').replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014\u2212]/g,'-').replace(/\u2192/g,'->').replace(/\u00b7/g,'-').replace(/\u2026/g,'...').replace(/[^\x20-\x7E]/g,'');
  const pdfEsc=s=>pdfClean(s).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
  const pdfW=(s,size,bold)=>{let w=0;for(const ch of pdfClean(s))w+=/[0-9$#_]/.test(ch)?556:/[ ,.:;'!|ilI]/.test(ch)?278:/[-()\/frtj]/.test(ch)?333:ch==='%'?889:/[mwMW]/.test(ch)?833:/[A-Z&]/.test(ch)?667:/[a-z]/.test(ch)?530:556;return w*size/1000*(bold?1.06:1);};
  const pdfWrap=(s,width,size)=>{const out=[];let line='';for(const word of pdfClean(s).split(/\s+/).filter(Boolean)){const t=line?line+' '+word:word;if(pdfW(t,size)>width&&line){out.push(line);line=word;}else line=t;}if(line)out.push(line);return out;};
  function pdfBuild(ops){const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`];
    let out='%PDF-1.4\n';const offs=[];objs.forEach((o,i)=>{offs.push(out.length);out+=`${i+1} 0 obj\n${o}\nendobj\n`;});
    const x=out.length;out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offs.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;return out;}
  function cmpPdf({r,title,subtitle}){const ops=[],rgb=h=>[1,3,5].map(i=>(parseInt(h.slice(i,i+2),16)/255).toFixed(3)).join(' ');
    const txt=(x,y,s,size=10,bold=false,col='#1f2937')=>ops.push(`BT /F${bold?2:1} ${size} Tf ${rgb(col)} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfEsc(s)}) Tj ET`);
    const rtxt=(xr,y,s,size,bold,col)=>txt(xr-pdfW(s,size,bold),y,s,size,bold,col);
    const rect=(x,y,w,h,col)=>ops.push(`${rgb(col)} rg ${x} ${y.toFixed(1)} ${w} ${h.toFixed(1)} re f`);
    const line=(x1,y1,x2,y2,col='#d9d3c5')=>ops.push(`${rgb(col)} RG 0.6 w ${x1} ${y1.toFixed(1)} m ${x2} ${y2.toFixed(1)} l S`);
    const c=r.cfg,today=new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
    rect(0,736,612,56,'#0a1830');txt(40,766,'SOS Realty Group',15,true,'#f3e2bf');txt(40,750,'Janardhan Vangala  -  (702) 215-1838  -  realtorjanardhan@gmail.com  -  cherishhomesrealty.com',9,false,'#ffffff');rtxt(572,766,today,9,false,'#f3e2bf');
    txt(40,702,'Assumption vs New Loan',20,true,'#0a1830');txt(40,684,title,12,true);if(subtitle)txt(40,669,subtitle,10,false,'#6b6457');
    const X={l:40,a:262,n:352,d:446,c:456,w:116};let y=640;
    const head=['','Assumption','New loan','Benefit'];rect(36,y-6,540,22,'#efe6d2');head.forEach((h,i)=>i?rtxt([0,X.a,X.n,X.d][i],y+2,h,9.5,true,'#0a1830'):0);txt(X.c,y+2,'Comments',9.5,true,'#0a1830');
    y-=12;
    for(const [l,a,n,d,note,kind] of cmpRows(r)){const lines=pdfWrap(note,X.w,7.5),h=Math.max(17,lines.length*8.5+6);y-=h;
      if(kind==='section'){y-=4;rect(36,y,540,h,'#efe6d2');txt(X.l,y+h-12,l,9.5,true,'#0a1830');txt(X.c,y+h-12,note,7.5,false,'#6b6457');continue;}
      if(kind==='total')rect(36,y,540,h,'#e7f3ec');
      const ty=y+h-12,bold=kind==='total';txt(X.l,ty,l,9.5,true,'#0a1830');rtxt(X.a,ty,a,9.5,bold);rtxt(X.n,ty,n,9.5,bold);
      if(d)rtxt(X.d,ty,d,9.5,true,d.startsWith('−')?'#b23a17':'#1f7a52');lines.forEach((t,i)=>txt(X.c,ty-i*8.5+1,t,7.5,false,'#6b6457'));line(36,y,576,y);}
    y-=22;const mo=r.monthly,dn=r.downBen;
    pdfWrap(`Assuming this loan costs about ${m0(Math.abs(mo))} ${mo>=0?'less':'more'} a month than a new ${c.term}-year loan at ${p3(c.rate)} with ${c.downPct}% down, and needs ${m0(Math.abs(dn))} ${dn>=0?'less':'more'} cash down.`,530,10.5).forEach(t=>{txt(40,y,t,10.5,true,'#0a1830');y-=14;});
    pdfWrap(cmpEquity(r).replace(/<[^>]+>/g,''),530,10).forEach(t=>{txt(40,y,t,10,false,'#0a1830');y-=13;});
    y-=6;pdfWrap(c.disclaimer,530,8).forEach(t=>{txt(40,y,t,8,false,'#6b6457');y-=11;});
    txt(40,40,`Prepared ${today}. Questions? Call or text Janardhan at (702) 215-1838.`,8,false,'#6b6457');
    return pdfBuild(ops.join('\n'));}
  function cmpDownload(key){const it=state.cmpCache.get(key);if(!it){feedback('Open the comparison first, then download it.');return;}
    const name=('Assumption vs new loan - '+pdfClean(it.title)).replace(/[^A-Za-z0-9 ._-]+/g,' ').replace(/\s+/g,' ').trim()+'.pdf';
    const s=cmpPdf(it),bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i)&255;download(name,bytes,'application/pdf');MockAPI.track&&MockAPI.track('pdf',{route:state.route});}

  /* ---------- Deal page for a locked (teaser) assumable deal: the numbers and the comparison, no address ---------- */
  function assumableDealView(){const T=(MockAPI.teasers()||{}).assumable||[],t=T.find(x=>x.deal===String(state.params.id||''));
    if(!invLocked()&&!t)return `${heading('assumable-deal')}<p class="asl-empty">You can see every property with its address on <button type="button" class="adm-link" data-go="assumable-loans">Assumable properties</button>; open a home there to see its comparison.</p>`;
    if(!t)return `${heading('assumable-deal')}<p class="asl-empty">That deal is no longer listed. <button type="button" class="adm-link" data-go="assumable-loans">See all assumable properties</button></p>`;
    const r=asCompare({price:t.price,balance:t.balance,rate:t.rate,months:t.months,piti:t.piti});
    const facts=[['Loan program',`<span class="asl-prog">${esc(t.program)}</span>`],['Interest rate',`<b class="asl-rate">${t.rate!=null?pct(t.rate):'—'}</b>`],['Monthly payment',t.piti?`${usd(t.piti)}<small>PITI: taxes &amp; insurance included</small>`:`${t.payment?usd(t.payment):'—'}<small>principal &amp; interest</small>`],['Remaining balance',t.balance?usd(t.balance):'—'],['Remaining term',invTerm(t.months)],['Down payment required',`${t.downPayment!=null?usd(t.downPayment):'—'}${t.downEstimated?'<small>estimated</small>':''}`],['Rental restrictions',esc(t.rentalRestrictions)],['Non-VA buyers accepted',esc(t.nonVaBuyers||'Not known')]];
    return `${heading('assumable-deal')}<div class="studio-detail-breadcrumb"><button data-go="assumable-loans">← All assumable properties</button></div>
      <section class="pd-loan asd-head"><div class="pd-loan-head"><h2>Deal ${esc(t.deal)} <em>${esc(t.city||'Las Vegas area')}${t.zip?' '+esc(t.zip):''}</em></h2>${t.verified?'<span class="asl-ver yes big">Loan verified</span>':''}</div><dl class="pd-loan-grid">${facts.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <p class="pd-loan-note">The address and photos stay private until you sign the Investor Access Agreement. Assumption needs the loan servicer’s approval of the buyer’s credit and income.</p></section>
      ${cmpSection(r,'deal-'+t.deal,`Deal ${t.deal}`,[t.city,t.zip,t.program+' loan'].filter(Boolean).join(' - '))}${invUnlock('assumable-loans')}`;}
  function assumableTeaserView(){const T=(MockAPI.teasers()||{}).assumable||[],rates=T.map(t=>t.rate).filter(r=>r!=null),pays=T.map(t=>t.payment).filter(Boolean);
    return `${heading('assumable-loans')}${isAdm()?`<div class="asl-admin">Previewing what visitors without the Investor Access Agreement see. <button type="button" class="adm-link" data-action="as-preview">Back to the admin view</button></div>`:''}
    <div class="inv-banner">${invLockTile}<p><b>Addresses and photos are private.</b> You can see each loan’s rate, payment, balance, term and down payment below. Sign in and sign the Investor Access Agreement to see which homes they are.</p></div>
    <div class="asl-kpis"><div><span>ASSUMABLE PROPERTIES</span><b>${T.length}</b></div><div><span>LOWEST RATE</span><b>${rates.length?pct(Math.min(...rates)):'—'}</b></div><div><span>AVERAGE RATE</span><b>${rates.length?pct(rates.reduce((a,b)=>a+b,0)/rates.length):'—'}</b></div><div><span>LOWEST PAYMENT (P&amp;I)</span><b>${pays.length?usd(Math.min(...pays)):'—'}</b></div></div>
    ${aslViewToggle()}${state.asView==='map'?aslMapBlock('teaser',T):''}<div class="asl-wrap" ${state.asView==='map'?'hidden':''}><table class="asl-table inv-table"><thead><tr><th scope="col">Property</th><th scope="col">Zip code</th><th scope="col">Loan program</th><th scope="col">Interest rate</th><th scope="col">Monthly payment</th><th scope="col">Remaining balance</th><th scope="col">Remaining term</th><th scope="col">Down payment required</th><th scope="col">Rental restrictions</th><th scope="col">Non-VA buyers accepted</th><th scope="col">${esc(cmpHead())}</th></tr></thead><tbody>
    ${T.map(t=>`<tr><td><button type="button" class="inv-home inv-open" data-action="as-deal" data-id="${esc(t.deal)}" title="See this deal and how it compares with a new loan">${invLockTile}<span><b>Deal ${esc(t.deal)}</b><small>${esc(t.city||'Las Vegas area')}${t.verified?' · <span class="inv-ver">Loan verified</span>':''}</small><small class="inv-more">See details →</small></span></button></td><td data-label="Zip code"><b>${esc(t.zip||'—')}</b></td><td data-label="Loan program"><span class="asl-prog">${esc(t.program)}</span></td>
      <td data-label="Interest rate"><b class="asl-rate">${t.rate!=null?pct(t.rate):'—'}</b></td><td data-label="Monthly payment">${t.piti?`${usd(t.piti)}<small>PITI, taxes &amp; insurance included</small>`:`${t.payment?usd(t.payment):'—'}<small>principal &amp; interest</small>`}</td><td data-label="Remaining balance">${t.balance?usd(t.balance):'—'}</td>
      <td data-label="Remaining term">${invTerm(t.months)}</td><td data-label="Down payment required">${t.downPayment!=null?usd(t.downPayment):'—'}${t.downEstimated?'<small>estimated</small>':''}</td><td data-label="Rental restrictions">${esc(t.rentalRestrictions)}</td><td data-label="Non-VA buyers accepted">${esc(t.nonVaBuyers||'Not known')}</td><td data-label="${esc(cmpHead())}">${cmpCell(asCompare({price:t.price,balance:t.balance,rate:t.rate,months:t.months,piti:t.piti}))}</td></tr>`).join('')||`<tr><td colspan="11" class="asl-empty">No assumable properties right now. New ones are checked every morning.</td></tr>`}
    </tbody></table></div>${invUnlock('assumable-loans')}`;}
  function rentalsTeaserView(){const T=(MockAPI.teasers()||{}).rentals||[],y=T.filter(t=>t.grossYield!=null),rps=T.filter(t=>t.rentPerSqft);
    return `${heading('rentals')}
    <div class="inv-banner">${invLockTile}<p><b>Addresses and photos are private.</b> You can see each home’s rent, rent per square foot and yields below. Sign in and sign the Investor Access Agreement to see which homes they are.</p></div>
    <div class="asl-kpis"><div><span>TURNKEY RENTALS</span><b>${T.length}</b></div><div><span>AVERAGE GROSS YIELD</span><b>${y.length?trPct(y.reduce((a,t)=>a+t.grossYield,0)/y.length):'—'}</b></div><div><span>BEST RENT-TO-PRICE</span><b>${y.length?trPct(Math.max(...y.map(t=>t.rentToPrice))):'—'}</b></div><div><span>AVERAGE RENT PER SQ FT</span><b>${rps.length?trMoney2(rps.reduce((a,t)=>a+t.rentPerSqft,0)/rps.length):'—'}</b></div></div>
    <div class="asl-wrap"><table class="asl-table inv-table tr-public"><thead><tr><th scope="col">Property</th><th scope="col">Zip code</th><th scope="col">Monthly rent</th><th scope="col">Rent per sq ft</th><th scope="col">Gross yield</th><th scope="col">Rent-to-price</th><th scope="col">GRM</th><th scope="col">Est. net yield</th><th scope="col">Lease ends</th></tr></thead><tbody>
    ${T.map(t=>`<tr><td><span class="inv-home">${invLockTile}<span><b>Deal ${esc(t.deal)}</b><small>${esc(t.city||'Las Vegas area')} · ${t.beds||'?'} bd · ${t.baths||'?'} ba${t.sqft?' · '+Number(t.sqft).toLocaleString()+' sq ft':''}</small></span></span></td><td data-label="Zip code"><b>${esc(t.zip||'—')}</b></td>
      <td data-label="Monthly rent"><b>${t.rent?usd(t.rent):'Ask us'}</b></td><td data-label="Rent per sq ft">${trMoney2(t.rentPerSqft)}</td><td data-label="Gross yield"><b class="asl-rate">${trPct(t.grossYield)}</b></td><td data-label="Rent-to-price">${trPct(t.rentToPrice)}${t.rentToPrice!=null&&t.rentToPrice>=1?'<small>meets the 1% rule</small>':''}</td>
      <td data-label="GRM">${t.grm??'—'}</td><td data-label="Est. net yield">${trPct(t.netYield)}<small>after taxes &amp; HOA</small></td><td data-label="Lease ends">${t.leaseEnds?esc(new Date(t.leaseEnds+'-15T12:00:00Z').toLocaleDateString('en-US',{month:'short',year:'numeric'})):'Not stated'}${t.monthsLeft!=null?`<small>${t.monthsLeft} month${t.monthsLeft===1?'':'s'} left</small>`:''}${t.tenantPays?`<small>Tenant pays: ${esc(t.tenantPays)}</small>`:''}</td></tr>`).join('')||`<tr><td colspan="9" class="asl-empty">No turnkey rentals right now. New ones are checked every morning.</td></tr>`}
    </tbody></table></div>${invUnlock('rentals')}
    <p class="tr-note">Rent and lease terms come from the listing and are not verified. Gross yield = annual rent ÷ list price. Rent-to-price = monthly rent ÷ list price. GRM = list price ÷ annual rent. Estimated net yield subtracts property taxes and HOA dues only.</p>`;}
  const invLocked=()=>{const i=MockAPI.investor&&MockAPI.investor();return !!(i&&!i.access);};
  async function invSubmit(f){const d=Object.fromEntries(new FormData(f)),err=f.querySelector('.inv-err');
    const res=await MockAPI.agreeInvestor(d.signedName,d.version,!!f.elements.agree.checked);
    if(!res||res.ok===false){err.hidden=false;err.textContent=(res&&res.error)||'Not signed. Try again.';return;}
    feedback('Thank you. Full details are unlocked.');paint();}
  /* ---- Admin → Investor access ---- */
  function admInvestors(){const rows=MockAPI.getInvestorAgreements(),inv=MockAPI.investor()||{},q=(A.invQ||'').toLowerCase();
    const ls=rows.filter(r=>!q||[r.name,r.email,r.signedName].join(' ').toLowerCase().includes(q)),live=rows.filter(r=>!r.revokedAt&&r.current);
    return `<p class="adm-muted pc-src">Visitors see assumable and turnkey rental numbers and zip codes only. Signing the agreement shows them addresses, photos and full details. ${inv.gate===false?'<b>Hiding is switched off in Configuration, so everyone sees full details.</b>':''} Change the agreement or switch this off in <button type="button" class="adm-link" data-action="adm-tab" data-tab="config">Configuration → Investor Access</button>. Changing the agreement asks everyone to sign again.</p>
      <div class="ch-kpis"><div><span>SIGNED (CURRENT VERSION)</span><b>${new Set(live.map(r=>r.userId)).size}</b></div><div><span>ALL SIGNATURES</span><b>${rows.length}</b></div><div><span>OLD VERSION</span><b>${rows.filter(r=>!r.current&&!r.revokedAt).length}</b></div><div><span>REVOKED</span><b>${rows.filter(r=>r.revokedAt).length}</b></div></div>
      <div class="crm-top"><form class="adm-filters crm-filters" id="admInvFilters" onsubmit="return false"><label class="adm-search"><input name="invQ" value="${esc(A.invQ||'')}" placeholder="Search name or email…" aria-label="Search signatures"></label></form><div class="crm-top-actions"><button type="button" class="adm-mini ghost" data-action="inv-export">Export CSV</button></div></div>
      <div class="adm-table-wrap"><table class="adm-table cl-table"><thead><tr><th>Signed</th><th>Account name</th><th>Email</th><th>Typed signature</th><th>Agreement</th><th>IP address</th><th>Status</th><th></th></tr></thead><tbody id="invResults">
      ${ls.map(r=>`<tr><td data-sort="${esc(r.signedAt)}" class="cl-nowrap">${esc(new Date(r.signedAt).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}))}</td><td>${esc(r.name||'—')}</td><td>${r.email?`<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>`:'—'}</td><td><i>${esc(r.signedName)}</i></td>
        <td>${r.current?'<span class="gr-st">Current</span>':'<span class="gr-st skip">Older version</span>'}</td><td>${esc(r.ip||'—')}</td><td>${r.revokedAt?`<span class="gr-st bad">Revoked</span><small class="adm-muted ch-id">${esc(r.revokedBy||'')}</small>`:r.current?'<span class="gr-st">Has access</span>':'<span class="gr-st skip">Must sign again</span>'}</td>
        <td class="adm-edit-col">${r.revokedAt?'':`<button type="button" class="adm-link danger" data-action="inv-revoke" data-id="${esc(r.id)}">Revoke</button>`}</td></tr>`).join('')||`<tr><td colspan="8" class="adm-empty">${rows.length?'No signatures match.':'Nobody has signed yet.'}</td></tr>`}
      </tbody></table></div>`;}
  async function invDo(action,t){
    if(action==='inv-start'){state.afterAuth=t.dataset.route||null;open('account');state.accountMode=t.dataset.mode==='in'?'in':'up';paint();return true;}
    if(action==='inv-revoke'){if(!confirm('Revoke this person’s access? They will need to sign again to see full details.'))return true;const res=await MockAPI.revokeInvestor(t.dataset.id);feedback(res&&res.ok===false?res.error:'Access revoked.');paint();return true;}
    if(action==='inv-export'){const rows=MockAPI.getInvestorAgreements().map(r=>({'Signed At':r.signedAt,'Account Name':r.name,'Email':r.email,'Typed Signature':r.signedName,'Agreement Version':r.version,'Current Version':r.current?'Yes':'No','IP Address':r.ip,'Revoked At':r.revokedAt||'','Revoked By':r.revokedBy||''}));download('sos-investor-agreements.csv',toCSV(rows),'text/csv');return true;}
    return false;}
  function invInput(e){const el=e.target;if(!el.closest('#admInvFilters')||el.name!=='invQ')return false;A.invQ=el.value;const r=$('#invResults');if(r){const tmp=document.createElement('div');tmp.innerHTML=admInvestors();r.innerHTML=tmp.querySelector('#invResults').innerHTML;}return true;}
  /* ======================= Admin → Builder deals ======================= */
  const dealState=d=>{const t=MockAPI.localDay(new Date());return !d.active?'Off':d.endsOn&&d.endsOn<t?'Expired':d.startsOn&&d.startsOn>t?'Scheduled':'Live';};
  function admDeals(){const ds=MockAPI.getDeals(),e=A.dealEdit,cur=e&&e!=='new'?ds.find(d=>d.id===e):null,v=k=>esc(cur?cur[k]??'':'');
    if(DataPorts.mode!=='database')return `<p class="crm-empty big">Builder deals are saved in the database. Start the site with the local server and sign in as an admin.</p>`;
    const form=e?`<form class="crm-panel" id="admDealForm"><header><h3>${cur?'Edit deal':'Add a builder deal'}</h3><button type="button" class="adm-link" data-action="deal-cancel">Cancel</button></header><div class="crm-grid">
      <label>Builder<input name="builder" required value="${v('builder')}" list="dealBuilders" placeholder="e.g. builder name"></label><datalist id="dealBuilders">${[...new Set([...ds.map(d=>d.builder),...MockAPI.listings.map(h=>h.builder).filter(Boolean)])].map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
      <label>Community<input name="community" value="${v('community')}"></label><label>Area / city<input name="city" value="${v('city')}" placeholder="Las Vegas, Henderson…"></label>
      <label class="wide">Headline<input name="title" required maxlength="160" value="${v('title')}" placeholder="e.g. 4.99% fixed rate on quick move-in homes"></label>
      <label>Type<select name="type">${MockAPI.DEAL_TYPES.map(t=>`<option ${cur&&cur.type===t?'selected':''}>${t}</option>`).join('')}</select></label><label>Amount (shown as a badge)<input name="amount" value="${v('amount')}" placeholder="$15,000 or 4.99%"></label><label>Show order<input name="sort" type="number" value="${v('sort')||0}"></label>
      <label>Starts<input name="startsOn" type="date" value="${v('startsOn')}"></label><label>Ends<input name="endsOn" type="date" value="${v('endsOn')}"></label><label>Builder link<input name="link" type="url" value="${v('link')}" placeholder="https://"></label>
      <label class="wide">Details and conditions<textarea name="details" rows="3" placeholder="Who qualifies, lender requirements, which homes…">${v('details')}</textarea></label>
      <label class="crm-check-row"><input type="checkbox" name="active" ${!cur||cur.active?'checked':''}> Show on the New Construction page</label></div><div class="crm-form-foot"><button class="adm-mini">${cur?'Save changes':'Add deal'}</button></div></form>`:'';
    return `<div class="crm-top"><p class="adm-muted">Deals appear on the New Construction page while they are on and between their start and end dates (Las Vegas time).</p><div class="crm-top-actions"><button type="button" class="adm-btn" data-action="deal-edit" data-id="new">+ Add deal</button><button type="button" class="adm-mini ghost" data-go="new-construction">View page ↗</button></div></div>${form}
      <div class="adm-table-wrap"><table class="adm-table deal-table"><thead><tr><th>Builder</th><th>Community</th><th>Deal</th><th>Type</th><th>Amount</th><th>Starts</th><th>Ends</th><th>Status</th><th></th></tr></thead><tbody>
      ${ds.map(d=>{const st=dealState(d);return `<tr><td><b>${esc(d.builder)}</b>${d.city?`<small class="adm-muted">${esc(d.city)}</small>`:''}</td><td>${esc(d.community||'—')}</td><td>${esc(d.title)}</td><td>${esc(d.type)}</td><td>${esc(d.amount||'—')}</td><td data-sort="${esc(d.startsOn)}">${esc(d.startsOn?ncDealDate(d.startsOn):'—')}</td><td data-sort="${esc(d.endsOn)}">${esc(d.endsOn?ncDealDate(d.endsOn):'—')}</td><td><span class="deal-st st-${slug(st)}">${st}</span></td>
        <td class="adm-edit-col"><button type="button" class="adm-mini" data-action="deal-edit" data-id="${esc(d.id)}">Edit</button> <button type="button" class="adm-link" data-action="deal-toggle" data-id="${esc(d.id)}">${d.active?'Turn off':'Turn on'}</button> <button type="button" class="adm-link danger" data-action="deal-del" data-id="${esc(d.id)}">Delete</button></td></tr>`;}).join('')||`<tr><td colspan="9" class="adm-empty">No builder deals yet. Add the incentives builders are offering now.</td></tr>`}
      </tbody></table></div>`;}
  async function dealDo(action,t){const id=t.dataset.id;
    if(action==='deal-edit'){A.dealEdit=id;paint();setTimeout(()=>$('#admDealForm [name=builder]')?.focus(),0);return true;}
    if(action==='deal-cancel'){A.dealEdit=null;paint();return true;}
    if(action==='deal-toggle'){const d=MockAPI.getDeals().find(x=>x.id===id);if(!d)return true;const res=await MockAPI.saveDeal({...d,active:!d.active});feedback(res&&res.ok===false?res.error:d.active?'Deal turned off.':'Deal turned on.');paint();return true;}
    if(action==='deal-del'){const d=MockAPI.getDeals().find(x=>x.id===id);if(!confirm(`Delete the deal "${d?.title||''}"? This cannot be undone. To hide it but keep it, use Turn off.`))return true;const res=await MockAPI.deleteDeal(id);feedback(res&&res.ok===false?res.error:'Deal deleted.');if(A.dealEdit===id)A.dealEdit=null;paint();return true;}
    return false;}
  async function dealSubmit(f){const d=Object.fromEntries(new FormData(f));d.active=!!f.elements.active.checked;if(A.dealEdit&&A.dealEdit!=='new')d.id=A.dealEdit;
    const res=await MockAPI.saveDeal(d);if(res&&res.ok===false){feedback(res.error||'Not saved.');return;}A.dealEdit=null;feedback('Deal saved.');paint();}
  function assumableView(){return `${heading('assumable')}<div class="studio-pillbar as-actions"><button class="studio-btn" data-jump="as-list">Browse assumable homes ↗</button><button class="studio-btn secondary" data-go="contact">Talk with Janardhan</button><button class="studio-btn secondary" data-jump="as-faq">Assumable loan questions</button></div>
    <div class="cd-why-grid three as-steps">${[['Find the right listing','Janardhan flags homes whose sellers have an assumable FHA, VA or USDA loan.'],['Run the numbers','Compare the assumed payment with a new loan, and plan for the equity gap.'],['Qualify with the servicer','The loan servicer reviews your credit and income, then approves the assumption.']].map(([t,d],i)=>`<article><span>STEP 0${i+1}</span><h3>${t}</h3><p>${d}</p></article>`).join('')}</div>
    <div class="assumable-explainer"><div><span class="studio-eyebrow">A SMARTER WAY TO BUY</span><h2>What is an <em>assumable loan?</em></h2><p>Some existing FHA and VA mortgages can be transferred from seller to a qualified buyer, subject to the program rules and the loan servicer's approval. If an existing rate is lower than the rate on a new loan, the monthly principal and interest may be lower.</p><p><strong>Important:</strong> The buyer must also cover the difference between the purchase price and the outstanding loan balance (the equity gap), using cash or other financing. Qualification, release of liability, fees, and timing must all be checked with the loan servicer.</p><button class="studio-btn secondary" data-go="contact">Ask Janardhan about assumptions ↗</button></div><div class="assumable-diagram" aria-hidden="true"><span>EXISTING MORTGAGE</span><div class="assumable-diagram-disc">3.0<small>% EXAMPLE</small></div><div class="assumable-diagram-line"></div><strong>POTENTIAL RATE ADVANTAGE</strong></div></div>
    <div class="studio-section-title"><h2>Try an <em>assumption estimate.</em></h2><span>EDUCATIONAL EXAMPLE</span></div>
    <div class="studio-calculator assumable-calculator"><form id="studioAssumeForm" class="studio-calc-form">
      ${[['price','PURCHASE PRICE',600000,250000,1600000,10000],['balance','EXISTING LOAN BALANCE',350000,100000,1000000,10000],['rate','EXISTING LOAN RATE (%)',3,1,9,.1],['years','YEARS REMAINING',25,5,30,1],['market','COMPARISON RATE (%)',6.5,2,12,.1]].map(([k,label,val,min,max,step])=>`<div class="studio-range"><div class="studio-range-top"><label for="a-${k}">${label}</label><strong id="a-o-${k}">${k==='price'||k==='balance'?usd(val):k==='years'?val+' years':val+'%'}</strong></div><input id="a-${k}" name="${k}" type="range" value="${val}" min="${min}" max="${max}" step="${step}"></div>`).join('')}
    </form><div class="studio-calculator-results assumable-results"><span class="calc-label">ESTIMATED EXISTING LOAN PAYMENT</span><strong class="calc-total" id="assumePayment">—</strong><p>Monthly principal & interest only (on the outstanding balance)</p><div class="property-fact-row"><span>Same balance at comparison rate</span><strong id="assumeMarket">—</strong></div><div class="property-fact-row"><span>Illustrative monthly difference</span><strong id="assumeDifference">—</strong></div><div class="property-fact-row"><span>Purchase price less existing balance</span><strong id="assumeGap">—</strong></div><p class="studio-form-note">Comparative amortization assumes the same remaining term and loan balance. This is not a verified loan, rate quote, funding plan or affordability estimate. The equity gap may require significant additional financing, and taxes/insurance/HOA/fees are excluded.</p></div></div>
    <div class="studio-section-title" id="as-list"><h2>Assumable homes for sale <em>today.</em></h2><button class="studio-btn" data-action="assumable-report">Open the full assumable report ↗</button></div><p class="studio-disclaimer">Homes come from the mock Trestle feed. A home is assumable only when Assumable Data has a row for it.</p><div class="studio-listing-grid">${cards(MockAPI.listings.filter(h=>h.assumable))}</div>
    <section class="cd-faq" id="as-faq"><div><span class="studio-eyebrow">ASSUMABLE LOAN QUESTIONS</span><h2>Every assumption is <em>a little different.</em></h2><p>Janardhan is happy to walk through yours.</p><button class="studio-btn" data-go="contact">Ask Janardhan ↗</button></div>${faqList(assumableFaqs)}</section>`;}
  const ICON={
    heart:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3s-7.6-4.6-9.2-9.5C1.7 7.3 3.9 4 7.3 4c2 0 3.6 1.1 4.7 2.8C13.1 5.1 14.7 4 16.7 4c3.4 0 5.6 3.3 4.5 6.8-1.6 4.9-9.2 9.5-9.2 9.5Z"/></svg>',
    share:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5V20h14v-7.5"/></svg>',
    cash:'<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="4" width="13" height="8" rx="1.5"/><circle cx="8" cy="8" r="1.8"/></svg>',bank:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6.5 8 3l6 3.5M3.5 7v5M6.5 7v5M9.5 7v5M12.5 7v5M2 13.5h12"/></svg>',check:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 5"/></svg>',
    user:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4"/></svg>',
    eye:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    grid:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
    home:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/></svg>',
    inbox:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 13.5 6 5h12l2.5 8.5V19h-17Z"/><path d="M3.5 13.5h5l1 2.5h5l1-2.5h5"/></svg>',
    users:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3.3"/><path d="M2.8 19.5c.9-3.1 3.3-4.7 6.2-4.7s5.3 1.6 6.2 4.7"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 6.1M17.8 14.9c1.8.6 3 2 3.5 4.6"/></svg>',
    db:'<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/></svg>',
    pulse:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12h4l2.5-6 4 12 2.5-6h6"/></svg>',
    trend:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5l6 6 4-4 7 7M15 16.5h5.5V11"/></svg>',lock:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"/></svg>',flag:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/></svg>',
    gear:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
    tasks:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5 5 8l2.5-3M3.5 12.5 5 14l2.5-3M3.5 18.5 5 20l2.5-3"/><path d="M11 6.5h9.5M11 12.5h9.5M11 18.5h9.5"/></svg>',
    out:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4.5H5.5v15H14"/><path d="M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5"/></svg>',
    star:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 9.6 6h4.4L10.8 8.6 12.2 13 8 10.4 3.8 13l1.4-4.4L2 6h4.4Z"/></svg>',
    shield:'<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6 13 3.4v4.3c0 3.2-2.1 5.4-5 6.7-2.9-1.3-5-3.5-5-6.7V3.4Z"/></svg>'
  };
  const initials=n=>String(n||'?').split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('');
  const verifiedChip=h=>(h.badges||[]).map(b=>`<b class="hf-chip ver" title="${esc(b.title||b.label)}">${ICON[b.icon]||ICON.check}${esc(b.label)}</b>`).join('');
  const loadingBox=(msg='Loading…')=>`<div class="sos-loading" role="status"><span class="sos-spin" aria-hidden="true"></span><span>${esc(msg)}</span></div>`;
  /* Dec 26, 2026: menu links to the account page say "My account" once signed in (they said "Sign in / sign up" either way). */
  function syncAccountLinks(u){document.querySelectorAll('[data-studio="account"]').forEach(btn=>{if(btn.id==='headerAccount'||btn.closest('#studioOverlay'))return;
    const lab=btn.firstChild&&btn.firstChild.nodeType===3?btn.firstChild:null,txt=(lab?lab.textContent:btn.textContent).trim();
    if(!btn.dataset.signedOutLabel){if(!/^sign in/i.test(txt))return;btn.dataset.signedOutLabel=txt;}
    const want=u?'My account':btn.dataset.signedOutLabel;if(lab){if(lab.textContent.trim()!==want)lab.textContent=want+(lab.textContent.endsWith(' ')?' ':'');}else if(!btn.children.length)btn.textContent=want;});}
  function refreshAuth(){setTimeout(()=>window.prefillVisitorForms&&window.prefillVisitorForms(),0);const u=MockAPI.currentUser(),pending=!u&&MockAPI.sessionPending&&MockAPI.sessionPending(),b=$('#headerAccount');try{syncAccountLinks(u);}catch{}if(b){b.dataset.studio=u?.role==='admin'?'admin':'account';b.classList.toggle('in',!!u);b.setAttribute('aria-label',u?`${u.role==='admin'?'Open admin dashboard':'Open your account'} (${u.name})`:pending?'Checking your account':'Sign in or create an account');b.innerHTML=u?`<span class="hdr-avatar">${esc(initials(u.name))}</span><span class="hdr-acct-label">${esc(u.role==='admin'?'Dashboard':u.name.split(' ')[0])}</span>`:pending?`${ICON.user}<span class="hdr-acct-label">Account</span>`:`${ICON.user}<span class="hdr-acct-label">Sign in</span>`;}
    const m=$('#mobileAccount');if(m){m.dataset.studio=u?.role==='admin'?'admin':'account';m.firstChild.textContent=u?(u.role==='admin'?'Admin dashboard ':`My account (${u.name.split(' ')[0]}) `):pending?'Account ':'Sign in / create account ';}if(typeof fitHeader==="function")fitHeader();}

  /* ---------- Sign in / sign up ---------- */
  function authView(note=''){const up=state.accountMode==='up',demo=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)?MockAPI.DEMO_USERS:[]; // test logins only on the local test copy, never on the live site
    return `<section class="auth"><div class="auth-art"><img src="assets/vegas-valley.jpg?v=3" alt=""><div class="auth-art-copy"><span class="studio-eyebrow">YOUR HOME SEARCH, SAVED</span><h1>${up?'Create your <em>free account.</em>':'Welcome <em>back.</em>'}</h1><ul><li>${ICON.check}Save homes and compare assumable rates</li><li>${ICON.check}Get alerts when a low-rate FHA or VA home lists</li><li>${ICON.check}Book tours and track your requests</li></ul></div></div>
      <div class="auth-card">${note?`<p class="auth-note">${note}</p>`:''}${state.authMsg?`<p class="auth-note auth-msg" role="status">${state.authMsg}</p>`:''}${state.authStep?authStepView(state.authStep):`<div class="auth-tabs" role="tablist"><button type="button" role="tab" aria-selected="${!up}" data-action="account-mode" data-mode="in" class="${up?'':'active'}">Sign in</button><button type="button" role="tab" aria-selected="${up}" data-action="account-mode" data-mode="up" class="${up?'active':''}">Create account</button></div>${socialButtons()}
      <form id="studioAuthForm" data-mode="${up?'up':'in'}" novalidate>${up?`<div class="auth-two">${field('name','Full name','<input required autocomplete="name" placeholder="Alex Morgan">')}${field('phone','Phone (optional)','<input type="tel" autocomplete="tel" placeholder="Your phone number">')}</div>`:''}
        ${field('email','Email',`<input type="email" required autocomplete="email" placeholder="you@example.com" value="${esc(state.authEmail||'')}">`)}
        <label class="studio-field"><span class="auth-field-row"><span>Password</span>${up?'':'<button type="button" class="auth-forgot" data-action="auth-forgot">Forgot password?</button>'}</span><span class="auth-pw"><input name="password" type="password" required minlength="${up?8:1}" autocomplete="${up?'new-password':'current-password'}" placeholder="${up?'At least 8 characters':'Your password'}"><button type="button" data-action="toggle-pw" aria-label="Show password">${ICON.eye}</button></span></label>
        ${up?`<label class="studio-field"><span>Confirm password</span><input name="password2" type="password" required minlength="8" autocomplete="new-password" placeholder="Type it again"></label>`:''}
        ${up?nlSignupBox()+`<label class="nl-signup auth-terms"><input type="checkbox" name="terms" required> I agree to the <a href="/terms.html" target="_blank" rel="noopener">Terms of use</a> and <a href="/privacy.html" target="_blank" rel="noopener">Privacy policy</a>.</label>`:''}<p class="auth-error" role="alert" hidden></p>
        <button class="studio-btn auth-submit" type="submit">${up?'Create account':'Sign in'}</button>
        <p class="auth-hint">${up?'We’ll email you a 6-digit verification code to confirm your address before you can sign in.':'Sign in with your verified email and password.'}</p>
        <p class="auth-switch">${up?'Already have an account? <button type="button" data-action="account-mode" data-mode="in">Sign in</button>':'New here? <button type="button" data-action="account-mode" data-mode="up">Create a free account</button>'}</p></form>`}
      ${demo.length&&!state.authStep?`<div class="auth-demo"><strong>Database accounts</strong><span>Tap one to fill it in. These accounts are stored in the database.</span>${demo.map(d=>`<button type="button" data-action="demo-login" data-email="${esc(d.email)}" data-pw="${esc(d.password)}"><b class="role ${d.role}">${d.role==='admin'?'Admin':'Buyer'}</b><span><code>${esc(d.email)}</code><code>${esc(d.password)}</code></span><i>Use ↗</i></button>`).join('')}</div>`:''}</div></section>`;}

  /* Google / Facebook buttons, shown when switched on in Configuration and set up on the server. */
  function socialButtons(){const so=(window.DataPorts?.siteFlags?.()||{}).signin||{};if(!so.google&&!so.facebook)return '';
    return `<div class="auth-social">${so.google?`<a class="auth-sso" href="/api/auth/google"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.8 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.8 6.1C6.6 42.6 14.6 48 24 48z"/></svg>Continue with Google</a>`:''}${so.facebook?`<a class="auth-sso fb" href="/api/auth/facebook"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z"/></svg>Continue with Facebook</a>`:''}
      <p class="auth-sso-note">You’ll be asked to share your email address; it’s required for your account. A phone number is optional. See our <a href="/privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</p></div><div class="auth-or"><span>or with email</span></div>`;}
  // An auth error with one button that takes the visitor to the other form, keeping the email they typed.
  function authErrWithAction(msg,action,email,label){return `<span>${esc(msg)}</span><br><button type="button" class="auth-inline-btn" data-action="${action}" data-email="${esc(email)}">${label}</button>`;}
  function authStepView(st){if(st.kind==='twofa')return twofaStep(st);if(st.kind==='forgot')return forgotStep(st);if(st.kind==='reset')return resetStep(st);return codeStep(st);}
  function codeStep(st){return `<form id="studioCodeForm" novalidate><span class="studio-eyebrow">EMAIL VERIFICATION</span><h2 class="auth-code-title">Verify your email</h2>
      ${st.note?`<p class="auth-note">${esc(st.note)}</p>`:''}
      <p class="auth-code-sub">We sent a 6-digit verification code to <b>${esc(st.sentTo)}</b>. It expires in ${st.minutes||10} minutes.</p>
      <label class="studio-field">6-digit code<input name="code" class="auth-code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="123456" aria-describedby="authCodeErr"></label>
      <p class="auth-error" id="authCodeErr" role="alert" hidden></p>
      <button class="studio-btn auth-submit" type="submit">Verify email and sign in</button>
      <p class="auth-switch"><button type="button" data-action="auth-resend">Send a new code</button> · <button type="button" data-action="auth-back">Back to sign in</button></p>
      <p class="auth-hint">Can’t find it? Check your spam or promotions folder.</p></form>`;}
  /* Second step of sign-in when two-step sign-in is on. */
  function twofaStep(st){const how=st.method==='app'?'Open your authenticator app and enter the 6-digit code it shows for Cherish Homes.':st.method==='sms'?`We texted a 6-digit code to <b>${esc(st.sentTo||'your phone')}</b>.`:`We emailed a 6-digit code to <b>${esc(st.sentTo||'your email')}</b>. It expires in 10 minutes.`;
    return `<form id="studioTwofaForm" novalidate><span class="studio-eyebrow">TWO-STEP SIGN-IN</span><h2 class="auth-code-title">${st.backup?'Use a backup code':'Enter your sign-in code'}</h2>
      ${st.note?`<p class="auth-note">${esc(st.note)}</p>`:''}
      <p class="auth-code-sub">${st.backup?'Enter one of the backup codes you saved when you turned on two-step sign-in. Each code works once.':how}</p>
      ${st.backup?`<label class="studio-field">Backup code<input name="code" class="auth-code-input" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="12" required placeholder="abcd-efgh"></label>`
        :`<label class="studio-field">6-digit code<input name="code" class="auth-code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="123456"></label>`}
      <label class="auth-trust"><input type="checkbox" name="trust" ${st.trust?'checked':''}> Trust this browser for 30 days</label>
      <p class="auth-error" role="alert" hidden></p>
      <button class="studio-btn auth-submit" type="submit">Sign in</button>
      <p class="auth-switch">${st.method!=='app'&&!st.backup?'<button type="button" data-action="twofa-resend">Send a new code</button> · ':''}<button type="button" data-action="twofa-backup">${st.backup?'Use the '+(st.method==='app'?'authenticator code':st.method==='sms'?'texted code':'emailed code')+' instead':'Use a backup code'}</button> · <button type="button" data-action="auth-back">Back to sign in</button></p>
      <p class="auth-hint">Lost your phone and your backup codes? Call Janardhan at (702) 215-1838 to get back in.</p></form>`;}
  function forgotStep(st){return `<form id="studioForgotForm" novalidate><span class="studio-eyebrow">PASSWORD RESET</span><h2 class="auth-code-title">Reset your password</h2>
      <p class="auth-code-sub">Enter the email address for your account and we’ll send a 6-digit reset code.</p>
      ${field('email','Email',`<input type="email" required autocomplete="email" value="${esc(st.email||'')}" placeholder="you@example.com">`)}
      <p class="auth-error" role="alert" hidden></p>
      <button class="studio-btn auth-submit" type="submit">Send reset code</button>
      <p class="auth-switch"><button type="button" data-action="auth-back">Back to sign in</button></p></form>`;}
  function resetStep(st){return `<form id="studioResetForm" novalidate><span class="studio-eyebrow">STEP 2 OF 2</span><h2 class="auth-code-title">Choose a new password</h2>
      <p class="auth-code-sub">We sent a 6-digit reset code to <b>${esc(st.sentTo)}</b>. It expires in ${st.minutes||10} minutes.</p>
      <label class="studio-field">6-digit code<input name="code" class="auth-code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="123456" aria-describedby="authResetErr"></label>
      <label class="studio-field">New password<span class="auth-pw"><input name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="At least 8 characters"><button type="button" data-action="toggle-pw" aria-label="Show password">${ICON.eye}</button></span></label>
      <label class="studio-field">Confirm new password<span class="auth-pw"><input name="confirm" type="password" required minlength="8" autocomplete="new-password" placeholder="Re-enter your new password"><button type="button" data-action="toggle-pw" aria-label="Show password">${ICON.eye}</button></span></label>
      <p class="auth-error" id="authResetErr" role="alert" hidden></p>
      <button class="studio-btn auth-submit" type="submit">Reset password</button>
      <p class="auth-switch"><button type="button" data-action="auth-reset-resend">Send a new code</button> · <button type="button" data-action="auth-forgot">Use a different email</button> · <button type="button" data-action="auth-back">Back to sign in</button></p>
      <p class="auth-hint">Can’t find it? Check your spam or promotions folder.</p></form>`;}
  /* Optional phone prompt on the account page, for people who signed in without one. */
  /* Visitor forms (Send a message, home value, tour/question, home page contact): when someone is signed in,
     fill their name, email and phone into empty fields. Admin screens are left alone. */
  function prefillVisitorForms(){const u=MockAPI.currentUser&&MockAPI.currentUser();if(!u)return;
    const vals={name:u.name||'',email:u.email||'',phone:u.phone||''};
    $$('#studioLeadForm,#studioTourForm,form[id^="studioTourForm"],#contactForm,#valuationForm,.studio-tour-form').forEach(f=>{
      for(const k of ['name','email','phone']){const el=f.elements&&f.elements[k];if(el&&!el.value&&vals[k]){el.value=vals[k];el.dataset.prefilled='1';}}});}
  window.prefillVisitorForms=prefillVisitorForms;
  function phonePrompt(u){if(u.phone&&u.phoneVerified)return '';try{if(!A.phoneSent&&sessionStorage.getItem('sosPhoneLater'))return '';}catch{}
    return `<div class="acct-phone"><div><strong>${u.phone?'Confirm your phone number':'Add your phone number'}</strong><span>Optional, but recommended, so Janardhan can reach you quickly about tours and new homes. We text you a code to confirm it.</span></div>${phoneBlock(u,true)}</div>`;}
  /* Adding or changing a phone number: text a code, then enter it. The number is saved only once confirmed. */
  function phoneBlock(u,prompt){const ready=MockAPI.smsReady(),sent=A.phoneSent;
    const off=ready?'':`<p class="acct-note">Text message codes are not set up on this site yet, so a phone number can’t be added right now.</p>`;
    if(sent)return `<form class="phone-step" id="phoneCodeForm" novalidate><p class="acct-note">We texted a 6-digit code to <b>${esc(sent.display)}</b>. It expires in 10 minutes.</p>
      <label>Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="123456" required></label>
      <p class="auth-error" role="alert" hidden></p><div class="phone-btns"><button class="studio-btn" type="submit">Confirm number</button><button type="button" class="adm-link" data-action="phone-resend">Send a new code</button><button type="button" class="adm-link" data-action="phone-change">Use a different number</button></div></form>`;
    const cur=u.phone?`<p class="phone-cur"><b>${esc(u.phone)}</b> ${u.phoneVerified?'<span class="phone-ok">✓ Confirmed</span>':'<span class="phone-no">Not confirmed</span>'}${!u.phoneVerified&&ready?` <button type="button" class="adm-link" data-action="phone-confirm-current">Text me a code</button>`:''}${prompt?'':` <button type="button" class="adm-link danger" data-action="phone-remove">Remove</button>`}</p>`:'';
    return `${prompt?'':cur}${off}<form class="phone-step" id="phoneStartForm" novalidate><label>${u.phone?'New mobile number':'Mobile number'}<input name="phone" type="tel" autocomplete="tel" placeholder="(702) 555-0123" ${ready?'':'disabled'} required></label>
      <p class="auth-error" role="alert" hidden></p><div class="phone-btns"><button class="studio-btn" type="submit" ${ready?'':'disabled'}>Text me a code</button>${prompt?'<button type="button" class="acct-phone-later" data-action="phone-later">Not now</button>':''}</div></form>`;}
  async function phoneSend(phone,form){const err=form&&$('.auth-error',form),btn=form&&$('button[type=submit]',form);if(btn){btn.disabled=true;btn.textContent='Sending…';}
    const res=await MockAPI.phoneStart(phone);if(btn){btn.disabled=false;btn.textContent='Text me a code';}
    if(!res||res.ok===false){if(err){err.hidden=false;err.textContent=res&&res.error||'The code could not be sent.';}else feedback(res&&res.error||'The code could not be sent.');return false;}
    A.phoneSent={phone:res.phone,display:res.display};paint();setTimeout(()=>$('#phoneCodeForm [name=code]')?.focus(),0);return true;}
  async function phoneSubmit(f){const err=$('.auth-error',f);err.hidden=true;
    if(f.id==='phoneStartForm'){const v=f.elements.phone.value.trim();if(!v){err.hidden=false;err.textContent='Enter your mobile number.';f.elements.phone.focus();return;}await phoneSend(v,f);return;}
    const code=f.elements.code.value.replace(/\D/g,'');if(code.length<4){err.hidden=false;err.textContent='Enter the code from the text message.';f.elements.code.focus();return;}
    const btn=$('button[type=submit]',f);btn.disabled=true;btn.textContent='Checking…';const res=await MockAPI.phoneVerify(A.phoneSent.phone,code);btn.disabled=false;btn.textContent='Confirm number';
    if(!res||res.ok===false){err.hidden=false;err.textContent=res&&res.error||'That code is not right.';return;}
    A.phoneSent=null;paint();feedback('Phone number confirmed.');}

  /* ---------- Buyer account ---------- */
  /* Account settings: name and phone, and the password. Email is the sign-in ID and is shown, not edited. */
  /* ---------- Two-step sign-in: account card and recommendation ---------- */
  const TF_NAMES={app:'Authenticator app',sms:'Text message',email:'Email code'};
  const tfS=()=>A.tf||(A.tf={});
  function twofaCard(u){const s=tfS(),pv=u.phone&&u.phoneVerified;
    if(s.codes)return `<p class="acct-note"><b>Save these backup codes now.</b> Each one signs you in once if you can't get a code (lost phone, no signal). They won't be shown again.</p>
      <ol class="tf-codes">${s.codes.map(c=>`<li><code>${esc(c)}</code></li>`).join('')}</ol>
      <div class="tf-acts"><button type="button" class="studio-btn secondary" data-action="tf-copy">Copy</button><button type="button" class="studio-btn secondary" data-action="tf-download">Download</button><button type="button" class="studio-btn" data-action="tf-done">I saved them</button></div>`;
    if(s.setup){const st=s.setup;return `${st.method==='app'?`<ol class="tf-steps"><li>Open an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, Authy or 1Password) and add an account.</li><li>Scan this QR code${window.SosQR?'':' (loading…)'}:<div class="tf-qr">${window.SosQR?SosQR.svg(st.uri,180):''}</div>Can't scan? Enter this key: <code class="tf-key">${esc(st.secret.replace(/(.{4})/g,'$1 ').trim())}</code></li><li>Type the 6-digit code the app shows:</li></ol>`
        :`<p class="acct-note">We ${st.method==='sms'?'texted':'emailed'} a 6-digit code to <b>${esc(st.sentTo)}</b>. Enter it to turn on two-step sign-in.</p>`}
      <form id="tfConfirmForm" class="tf-row" data-nospell novalidate><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" aria-label="6-digit code" required><button class="studio-btn" type="submit">Turn on</button><button type="button" class="adm-link" data-action="tf-cancel">Cancel</button></form>
      <p class="auth-error" role="alert" ${s.err?'':'hidden'}>${esc(s.err||'')}</p>`;}
    if(s.check)return `<p class="acct-note">${s.check.action==='disable'?'To turn off two-step sign-in, confirm it\'s you.':'To make new backup codes, confirm it\'s you.'} ${u.twofaMethod==='app'?'Enter the code from your authenticator app':`Enter the code we ${u.twofaMethod==='sms'?'texted':'emailed'} to ${esc(s.check.sentTo||'')}`}, or a backup code.</p>
      <form id="tfCheckForm" class="tf-row" data-nospell novalidate><input name="code" autocomplete="one-time-code" maxlength="12" placeholder="123456 or backup code" aria-label="Code" required><button class="studio-btn${s.check.action==='disable'?' tf-danger':''}" type="submit">${s.check.action==='disable'?'Turn off':'Make new codes'}</button><button type="button" class="adm-link" data-action="tf-cancel">Cancel</button></form>
      <p class="auth-error" role="alert" ${s.err?'':'hidden'}>${esc(s.err||'')}</p>`;
    if(u.twofaMethod)return `<p class="acct-note">On since ${esc(new Date(u.twofaEnabledAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}))} with <b>${TF_NAMES[u.twofaMethod]}</b>. When you sign in on a new browser you'll be asked for a code after your password.</p>
      <p class="acct-note">${u.twofaBackupLeft} backup code${u.twofaBackupLeft===1?'':'s'} left.${u.twofaBackupLeft<=3?' <b>Make new ones soon.</b>':''}</p>
      <div class="tf-acts"><button type="button" class="studio-btn secondary" data-action="tf-check" data-do="backups">New backup codes</button><button type="button" class="studio-btn secondary tf-danger" data-action="tf-check" data-do="disable">Turn off</button></div>`;
    return `<p class="acct-note">Add a second step after your password, so nobody can get into your account with your password alone. We recommend it, especially for the admin account.</p>
      <div class="tf-methods"><button type="button" class="tf-m" data-action="tf-start" data-m="app"><b>Authenticator app</b><small>Recommended. Works without signal.</small></button>
        <button type="button" class="tf-m" data-action="tf-start" data-m="sms" ${pv?'':'disabled'}><b>Text message</b><small>${pv?'Code to '+esc(u.phone):'Confirm your mobile number above first.'}</small></button>
        <button type="button" class="tf-m" data-action="tf-start" data-m="email"><b>Email code</b><small>Code to ${esc(u.email)}</small></button></div>
      <p class="auth-error" role="alert" ${s.err?'':'hidden'}>${esc(s.err||'')}</p>`;}
  function twofaNudge(u){if(!u||u.twofaMethod||A.tfLater)return '';if(u.twofaRemindAfter&&u.twofaRemindAfter>new Date().toISOString())return '';
    return `<div class="tf-nudge" role="note"><span class="tf-nudge-ico" aria-hidden="true">🔒</span><div><b>Recommended: turn on two-step sign-in.</b><span>A code from your phone after your password keeps your account safe even if your password is stolen.${u.role==='admin'?' This account can see every client\'s details.':''}</span></div>
      <button type="button" class="studio-btn" data-action="tf-setup-now">Set up now</button><button type="button" class="adm-link" data-action="tf-later">Remind me in 30 days</button></div>`;}
  function tfLoadQR(){if(window.SosQR||document.querySelector('script[data-qr]'))return;const sc=document.createElement('script');sc.src='assets/qr.js?v=1';sc.dataset.qr='1';sc.onload=()=>paint();document.head.appendChild(sc);}
  async function tfDo(action,t){const s=tfS();s.err='';
    if(action==='tf-setup-now'){A.acctOpen=true;if(state.route!=='account')open('account');else paint();setTimeout(()=>$('#acctTwofa')?.scrollIntoView({block:'center',behavior:'smooth'}),80);return true;}
    if(action==='tf-later'){A.tfLater=true;paint();await MockAPI.twofa('dismiss');return true;}
    if(action==='tf-cancel'){A.tf={};paint();return true;}
    if(action==='tf-start'){t.disabled=true;const res=await MockAPI.twofa('start',{method:t.dataset.m});t.disabled=false;if(!res||res.ok===false){s.err=res&&res.error||'Could not start.';paint();return true;}
      s.setup=res;if(res.method==='app')tfLoadQR();paint();setTimeout(()=>$('#tfConfirmForm [name=code]')?.focus(),50);return true;}
    if(action==='tf-check'){const u=MockAPI.currentUser();s.check={action:t.dataset.do};if(u.twofaMethod!=='app'){const res=await MockAPI.twofa('check',{});if(!res||res.ok===false){s.check=null;s.err=res&&res.error||'Could not send a code.';paint();return true;}s.check.ticket=res.ticket;s.check.sentTo=res.sentTo;}
      paint();setTimeout(()=>$('#tfCheckForm [name=code]')?.focus(),50);return true;}
    if(action==='tf-copy'){try{await navigator.clipboard.writeText(s.codes.join('\n'));feedback('Backup codes copied.');}catch{feedback('Copy did not work in this browser. Use Download.');}return true;}
    if(action==='tf-download'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([`Cherish Homes backup codes for ${MockAPI.currentUser().email}\nEach code signs you in once.\n\n${s.codes.join('\n')}\n`],{type:'text/plain'}));a.download='cherish-homes-backup-codes.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);return true;}
    if(action==='tf-done'){A.tf={};paint();feedback('Two-step sign-in is on.');return true;}
    return false;}
  async function tfSubmit(f){const s=tfS(),code=f.elements.code.value.trim(),btn=f.querySelector('button[type=submit]');if(!code){f.elements.code.focus();return;}btn.disabled=true;
    let res;try{if(f.id==='tfConfirmForm')res=await MockAPI.twofa('confirm',{ticket:s.setup.ticket,code});
      else{const backup=/[a-z]/i.test(code);res=await MockAPI.twofa(s.check.action==='disable'?'disable':'backups',backup?{backupCode:code}:{code,ticket:s.check.ticket});}}finally{btn.disabled=false;}
    if(!res||res.ok===false){s.err=res&&res.error||'That did not work.';paint();setTimeout(()=>{const i=$('#tfConfirmForm [name=code],#tfCheckForm [name=code]');i?.select();},30);return;}
    if(f.id==='tfConfirmForm'){A.tf={codes:res.backupCodes};paint();return;}
    if(s.check.action==='disable'){A.tf={};paint();feedback('Two-step sign-in is off.');return;}
    A.tf={codes:res.backupCodes};paint();}
  function acctSettings(u){const via=(u.signInWith||[]).join(' and ');
    return `<section class="acct-set" aria-label="Account settings"><div class="acct-set-head"><h2>Account <em>settings.</em></h2><button type="button" class="adm-link" data-action="acct-settings">Close</button></div><div class="acct-set-grid">
      <form class="acct-card" id="acctProfileForm" novalidate><h3>Your details</h3>
        <label>Name<input name="name" value="${esc(u.name||'')}" maxlength="80" autocomplete="name" required></label>
        <label>Email<input value="${esc(u.email)}" disabled><small>Your email is how you sign in, so it can’t be changed here.</small></label>
        <p class="auth-error" role="alert" hidden></p><div class="acct-card-foot"><span class="acct-ok" role="status"></span><button class="studio-btn" type="submit">Save details</button></div></form>
      <div class="acct-card"><h3>Phone number</h3>${phoneBlock(u)}</div>
      ${nlAcctCard()}${u.role==='admin'?`<div class="acct-card push-card" id="acctPush"><h3>Phone notifications ${PUSH.sub?'<span class="tf-on">On</span>':''}</h3>${pushCard()}</div>`:''}
      <div class="acct-card tf-card" id="acctTwofa"><h3>Two-step sign-in ${u.twofaMethod?'<span class="tf-on">On</span>':'<span class="tf-off">Off · recommended</span>'}</h3>${twofaCard(u)}</div>
      <form class="acct-card" id="acctPasswordForm" novalidate><h3>${u.hasPassword?'Change password':'Set a password'}</h3>
        ${u.hasPassword?`<label>Current password<input name="current" type="password" autocomplete="current-password" required></label>`:`<p class="acct-note">You sign in with ${esc(via||'Google or Facebook')}. Set a password to also sign in with your email and password.</p>`}
        <label>New password<input name="password" type="password" autocomplete="new-password" minlength="8" required><small>At least 8 characters.</small></label>
        <label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" minlength="8" required></label>
        <label class="acct-show"><input type="checkbox" data-acct-show> Show passwords</label>
        <p class="auth-error" role="alert" hidden></p><div class="acct-card-foot"><span class="acct-ok" role="status"></span><button class="studio-btn" type="submit">${u.hasPassword?'Change password':'Set password'}</button></div>
        <p class="acct-note">${u.hasPassword?'Forgot your current password? Sign out and use “Forgot password?” on the sign-in page. ':''}Changing it signs you out on your other devices.</p></form>
    </div></section>`;}
  async function acctSubmit(f){const err=$('.auth-error',f),ok=$('.acct-ok',f),btn=$('button[type=submit]',f),label=btn.textContent;const fail=m=>{err.hidden=false;err.textContent=m;ok.textContent='';};err.hidden=true;ok.textContent='';
    if(f.id==='acctProfileForm'){const name=f.elements.name.value.trim();if(!name){fail('Enter your name.');f.elements.name.focus();return;}
      btn.disabled=true;btn.textContent='Saving…';const res=await MockAPI.saveProfile(name);btn.disabled=false;btn.textContent=label;
      if(!res||res.ok===false){fail(res&&res.error||'Could not save your details.');return;}paint();const f2=$('#acctProfileForm');if(f2)$('.acct-ok',f2).textContent='Saved.';return;}
    const cur=f.elements.current?f.elements.current.value:'',pw=f.elements.password.value,cf=f.elements.confirm.value;
    if(f.elements.current&&!cur){fail('Enter your current password.');f.elements.current.focus();return;}
    if(pw.length<8){fail('Use a new password with at least 8 characters.');f.elements.password.focus();return;}
    if(pw!==cf){fail('The two new passwords don’t match.');f.elements.confirm.focus();return;}
    btn.disabled=true;btn.textContent='Saving…';const res=await MockAPI.changePassword(cur,pw);btn.disabled=false;btn.textContent=label;
    if(!res||res.ok===false){fail(res&&res.error||'Could not change your password.');return;}
    paint();const f2=$('#acctPasswordForm');if(f2)$('.acct-ok',f2).textContent=res.firstPassword?'Password set.':'Password changed.';}
  /* ======================= Your pages (Admin → Users → Pages) =======================
     Review pages an admin turned on for this buyer, view only. The server builds each table with only the
     columns a buyer may see (page-access.js); a page that is not turned on returns nothing. */
  const MP={page:'',data:null,loading:false,err:''};
  const mpDate=v=>{const d=new Date(String(v).length===10?v+'T12:00:00':v);return isNaN(d)?esc(v):esc(d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}));};
  const mpCell=(v,type)=>{if(v==null||v==='')return '<td data-sort=""><span class="adm-muted">—</span></td>';const raw=['usd','rate','pct','num'].includes(type)?Number(v):type==='yes'?(v?1:0):String(v);
    const shown=type==='usd'?usd(v):type==='rate'?rate3(v):type==='pct'?(+Number(v).toFixed(2))+'%':type==='num'?esc(Number(v).toLocaleString()):type==='yes'?(v?'Yes':'No'):type==='date'?mpDate(v):type==='link'?(/^https?:\/\//i.test(v)?`<a href="${esc(v)}" target="_blank" rel="noopener">Open ↗</a>`:'—'):esc(v);
    return `<td data-sort="${esc(raw)}">${shown}</td>`;};
  async function mpLoad(page){MP.page=page;MP.data=null;MP.err='';MP.loading=true;paint();
    const res=await MockAPI.viewPage(page);if(MP.page!==page)return;MP.loading=false;
    if(!res||res.ok===false){MP.err=res&&res.error||'This page could not be loaded.';}else MP.data=res;paint();}
  function mpView(){if(MP.loading)return loadingBox('Loading…');if(MP.err)return `<p class="acct-empty">${esc(MP.err)}</p>`;const d=MP.data;if(!d)return '';
    if(d.needsAgreement)return `<section class="crm-panel mp-view"><header><h3>${esc(d.label)}</h3></header><p class="acct-note">This page shows assumable-loan or rental details, so it needs the Investor Access Agreement first. Sign it once on the Assumable homes page, then come back here.</p><p><button type="button" class="studio-btn" data-go="assumable-loans">Open Assumable homes ↗</button></p></section>`;
    const when=d.builtAt?new Date(d.builtAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';
    return `<section class="crm-panel mp-view"><header><h3>${esc(d.label)}</h3><span class="adm-muted">${d.rows.length.toLocaleString()} row${d.rows.length===1?'':'s'} · view only${when?' · as of '+esc(when):''} · <button type="button" class="adm-link" data-action="mp-refresh">Refresh</button></span></header>
      ${d.about?`<p class="adm-muted mp-about">${esc(d.about)}. Click a column heading to sort.</p>`:''}${d.note?`<p class="acct-empty">${esc(d.note)}</p>`:''}
      ${d.columns.length?`<div class="adm-table-wrap"><table class="adm-table mp-table"><thead><tr>${d.columns.map(c=>`<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${d.rows.map(r=>`<tr>${d.columns.map(c=>mpCell(r[c.key],c.type)).join('')}</tr>`).join('')||`<tr><td colspan="${d.columns.length}" class="adm-empty">Nothing here right now.</td></tr>`}</tbody></table></div>`:''}</section>`;}
  function myPagesBox(u){if(!u||u.role==='admin')return '';const ps=MockAPI.myPages();if(!ps.length)return '';
    return `<div class="studio-section-title" id="myPages"><h2>Your <em>pages.</em></h2></div><div class="mp-tabs">${ps.map(p=>`<button type="button" class="mp-tab${MP.page===p.key?' on':''}" data-action="mp-open" data-page="${esc(p.key)}" aria-pressed="${MP.page===p.key}"><b>${esc(p.label)}</b><small>${esc(p.about||'')}</small></button>`).join('')}</div>${MP.page&&ps.some(p=>p.key===MP.page)?mpView():''}`;}
  async function mpDo(action,t){
    if(action==='mp-open'){const k=t.dataset.page;if(MP.page===k){MP.page='';MP.data=null;paint();return true;}await mpLoad(k);return true;}
    if(action==='mp-refresh'){if(MP.page)await mpLoad(MP.page);return true;}
    if(action==='mp-grant-open'){A.mpGrant=A.mpGrant===Number(t.dataset.id)?null:Number(t.dataset.id);paintAdm();return true;}
    if(action==='mp-grant-cancel'){A.mpGrant=null;paintAdm();return true;}
    return false;}
  /* Admin → Users: the Pages cell and the checkbox row for one buyer. */
  function mpGrantCell(u){if(u.role==='admin')return '<td><span class="adm-muted">All (admin)</span></td>';const n=MockAPI.userPages(u.id).length;
    return `<td data-sort="${n}"><button type="button" class="adm-link" data-action="mp-grant-open" data-id="${u.id}" title="Choose which Review pages this person can see, view only">${n?`${n} page${n===1?'':'s'}`:'None'} · Choose</button></td>`;}
  function mpGrantRow(u,cols){if(A.mpGrant!==u.id||u.role==='admin')return '';const on=new Set(MockAPI.userPages(u.id));
    return `<tr class="adm-edit-row"><td colspan="${cols}"><form class="mp-grant" id="mpGrantForm" data-id="${u.id}"><h4>Pages ${esc(u.name)} can see <small class="adm-muted">view only, under “Your pages” on their account</small></h4>
      <div class="mp-grant-list">${MockAPI.shareablePages().map(p=>`<label><input type="checkbox" name="page" value="${esc(p.key)}" ${on.has(p.key)?'checked':''}><span><b>${esc(p.label)}</b><small>${esc(p.about)}${p.needsAgreement?' · needs the Investor Access Agreement':''}</small></span></label>`).join('')}</div>
      <p class="studio-form-note">They see only these columns: no notes, reject reasons, agent remarks or agent contact details, and no buttons that change anything.</p>
      <div class="adm-edit-actions"><button class="studio-btn" type="submit">Save pages</button><button type="button" class="studio-btn secondary" data-action="mp-grant-cancel">Cancel</button><span class="mp-msg" role="status"></span></div></form></td></tr>`;}
  async function mpGrantSubmit(f){const id=Number(f.dataset.id),pages=[...f.querySelectorAll('input[name=page]:checked')].map(x=>x.value),btn=f.querySelector('button[type=submit]'),msg=f.querySelector('.mp-msg');
    btn.disabled=true;msg.textContent='Saving…';const res=await MockAPI.grantPages(id,pages);btn.disabled=false;
    if(!res||res.ok===false){msg.textContent=res&&res.error||'Could not save.';return;}A.mpGrant=null;paintAdm();feedback(pages.length?`Saved: ${pages.length} page${pages.length===1?'':'s'} turned on.`:'Saved: no pages turned on.');}
  function accountView(){const u=MockAPI.currentUser();if(!u&&MockAPI.sessionPending&&MockAPI.sessionPending())return `<section class="acct">${loadingBox('Checking your sign-in…')}</section>`;if(!u)return authView();
    const favs=savedHomes(),searches=MockAPI.getSavedSearches(),alerts=MockAPI.getAlerts(),mine=MockAPI.getLeads().filter(l=>String(l.email).toLowerCase()===u.email.toLowerCase());
    const picks=MockAPI.listings.filter(h=>h.assumable&&!fav().includes(h.id)).sort((a,b)=>a.assumableRate-b.assumableRate).slice(0,3);
    return `<section class="acct"><header class="acct-head"><span class="hdr-avatar lg">${esc(initials(u.name))}</span><div><span class="studio-eyebrow">${u.role==='admin'?'ADMIN ACCOUNT':'YOUR ACCOUNT'}</span><h1>Hi, ${esc(u.name.split(' ')[0])}.</h1><p>${esc(u.email)} · member since ${esc(new Date(u.createdAt).toLocaleDateString('en-US',{month:'long',year:'numeric'}))}</p></div><div class="acct-head-actions">${u.role==='admin'?'<button class="studio-btn" data-go="admin">Open admin dashboard ↗</button>':''}<button class="studio-btn secondary" data-action="acct-settings" aria-expanded="${A.acctOpen?'true':'false'}">${ICON.gear}Account settings</button><button class="studio-btn secondary" data-action="sign-out">${ICON.out}Sign out</button></div></header>${twofaNudge(u)}${A.acctOpen?acctSettings(u):phonePrompt(u)}
      <div class="acct-stats">${[[fav().length,'Saved homes','organizer'],[searches.length,'Saved searches','organizer'],[alerts.length,'Listing alerts','alerts'],[mine.length,'Tour & info requests','contact']].map(([n,l,go])=>`<button data-go="${go}"><strong>${n}</strong><span>${l}</span></button>`).join('')}</div>
      ${myPagesBox(u)}
      <div class="studio-section-title"><h2>Your saved <em>homes.</em></h2><button data-go="search">Find more ↗</button></div>
      ${favs.length?`<div class="hf-grid acct-grid">${cards(favs)}</div>`:'<p class="acct-empty">Tap the heart on any home to keep it here.</p>'}
      ${mine.length?`<div class="studio-section-title"><h2>Your <em>requests.</em></h2></div><div class="acct-reqs">${mine.map(l=>`<div><b>${esc(l.intent==='tour'?'Tour request':l.intent==='sell'?'Valuation':'Question')}</b><span>${esc(l.home||'General')}</span><time>${esc(new Date(l.submittedAt).toLocaleDateString('en-US',{month:'short',day:'numeric'}))}</time><em class="lead-st st-${esc(l.status.toLowerCase().replace(/\s+/g,'-'))}">${esc(l.status)}</em></div>`).join('')}</div>`:''}
      <div class="studio-section-title"><h2>Lowest assumable rates <em>for you.</em></h2><button data-action="assumable-report">All assumable homes ↗</button></div><div class="hf-grid acct-grid">${cards(picks)}</div></section>`;}

  /* ======================= Social media links (Admin → Configuration → Social Media) ======================= */
  const SOCIAL=[
    ['facebook','Facebook','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8.5V6.8c0-.8.5-1.3 1.4-1.3H17V2.3h-2.6C11.6 2.3 10.5 4 10.5 6.4v2.1H8V12h2.5v9.7H14V12h2.7l.4-3.5H14Z"/></svg>'],
    ['instagram','Instagram','<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="17.3" cy="6.7" r="1.15"/></svg>'],
    ['linkedin','LinkedIn','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9h3.2v10.5H4.5zM6.1 3.8a1.85 1.85 0 1 1 0 3.7 1.85 1.85 0 0 1 0-3.7ZM10 9h3.1v1.5h.05c.43-.8 1.5-1.7 3.1-1.7 3.3 0 3.9 2.2 3.9 5v5.7h-3.2v-5c0-1.2 0-2.8-1.7-2.8s-2 1.3-2 2.7v5.1H10z"/></svg>'],
    ['youtube','YouTube','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15V9l5.2 3L10 15Z"/></svg>']];
  const safeSocialUrl=u=>/^https:\/\/[^\s"'<>]+$/i.test(String(u||''))?u:'';
  // Fills every footer icon row (the home page footer and the copy under each inner page) and the footer's text links.
  function renderSocial(){const links=(DataPorts.siteFlags?DataPorts.siteFlags().social:null);
    const get=k=>links?safeSocialUrl(links[k]):k==='facebook'?($('[data-social="facebook"]')?.getAttribute('href')||''):'';
    const html=SOCIAL.filter(([k])=>get(k)).map(([k,name,icon])=>`<a class="social-link s-${k}" href="${esc(get(k))}" target="_blank" rel="noopener me" aria-label="${name} (opens in a new tab)" title="${name}">${icon}</a>`).join('');
    $$('.social-links').forEach(el=>{el.innerHTML=html;el.hidden=!html;});
    $$('[data-social]').forEach(a=>{const u=get(a.dataset.social);if(u)a.href=u;a.hidden=!u;});}

  /* ======================= Website menu (header + mobile), Admin → Website menu ======================= */
  // The default menu is the one written in index.html. It is read once at start-up so it can be shown,
  // edited as a starting point, and restored. A saved menu (from the database) replaces it for everyone.
  const SITE_MENU={defaultHtml:null,mobileHtml:null,default:null};
  const CHEV='<svg class="nav-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.75 4.5 6 7.75 9.25 4.5"/></svg>';
  const mbId=()=>'m'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
  function captureDefaultMenu(){if(SITE_MENU.default)return;const nav=$('#siteHeader .main-nav'),mob=$('#mobileMenu nav');if(!nav)return;
    SITE_MENU.defaultHtml=nav.innerHTML;SITE_MENU.mobileHtml=mob?mob.innerHTML:'';
    const linkOf=b=>b.dataset.area?{type:'area',area:b.dataset.area}:{type:'page',page:b.dataset.studio||'search'};
    SITE_MENU.default={version:1,menus:[...nav.querySelectorAll(':scope > .nav-dropdown')].map((d,i)=>{const t=d.querySelector('.nav-trigger');
      return {id:'d'+i,label:t.textContent.trim(),kicker:d.querySelector('.nav-pop-kicker')?.textContent.trim()||'',link:linkOf(t),hidden:false,
        items:[...d.querySelectorAll('.nav-pop > button')].map((b,j)=>({id:'d'+i+'-'+j,label:(b.dataset.signedOutLabel||b.textContent).trim(),link:linkOf(b),hidden:false}))};})};}
  /* The saved menu, with menus added to the site since it was saved. The server stamps a saved menu with its version, so once an
     admin saves the menu again (keeping, moving, hiding or deleting the new one), their choice stands. */
  function savedMenu(){const m=MockAPI.getSiteMenu?MockAPI.getSiteMenu():null;if(!m||!Array.isArray(m.menus)||Number(m.version)>=4)return m;
    const has=page=>m.menus.some(x=>(x.link&&x.link.type==='page'&&x.link.page===page)||(x.items||[]).some(i=>i.link&&i.link.type==='page'&&i.link.page===page));
    const menus=[...m.menus];
    // Version 2 (Dec 25, 2026): Multi-Family Homes.
    if(Number(m.version||1)<2&&!has('multi-dwellings')){const at=menus.findIndex(x=>x.link&&x.link.page==='rentals');menus.splice(at<0?Math.min(2,menus.length):at+1,0,{id:'multi-dwellings',label:'Multi-Family Homes',kicker:'',link:{type:'page',page:'multi-dwellings'},hidden:false,items:[]});}
    // Version 3 (Dec 26, 2026): Mortgage Calculator, after New Construction.
    if(!has('buydown-calculator')&&!has('amortization')){const at=menus.findIndex(x=>x.link&&x.link.page==='new-construction'),pg=(id,label,page)=>({id,label,link:{type:'page',page},hidden:false});
      menus.splice(at<0?menus.length:at+1,0,{id:'mortgage-calculators',label:'Mortgage Calculator',kicker:'KNOW YOUR NUMBERS',link:{type:'page',page:'calculator'},hidden:false,items:(window.SOSCalc&&SOSCalc.menu||[['calculator','Mortgage payment calculator']]).map(([page,label],i)=>pg('mc-'+(i+1),label,page))});}
    // Version 4 (Dec 27, 2026): one job per menu. Buy = searching; Investors = rentals, multi-family, price changes, DSCR;
    // Assumable = assumable homes, how it works, assumable vs. new loan; all calculators only under Mortgage Calculator.
    if(Number(m.version||1)<4){const goesTo=(x,pages)=>x&&x.link&&x.link.type==='page'&&pages.includes(x.link.page),pg=(id,label,page)=>({id,label,link:{type:'page',page},hidden:false});
      const mf=menus.findIndex(x=>goesTo(x,['multi-dwellings'])&&!(x.items||[]).length);if(mf>=0&&menus.some(x=>goesTo(x,['rentals'])))menus.splice(mf,1);
      const tidy=(menu,drop,want)=>{const items=(menu.items||[]).filter(i=>!goesTo(i,drop));want.forEach(([id,label,page])=>{if(!items.some(i=>goesTo(i,[page])))items.push(pg(id,label,page));});return {...menu,items};};
      menus.forEach((x,i)=>{
        if(goesTo(x,['search']))menus[i]=tidy(x,['assumable','assumable-loans','calculator'],[['buy-pc','Price reductions','price-changes']]);
        else if(goesTo(x,['rentals']))menus[i]=tidy(x,['assumable','assumable-loans','calculator','price-changes'],[['inv-mf','Multi-family homes','multi-dwellings'],['inv-dscr','Investor DSCR & cash flow calculator','dscr-calculator']]);
        else if(goesTo(x,['assumable-loans','assumable']))menus[i]=tidy(x,['calculator'],[['as-calc','Assumable vs. new loan calculator','assumable-calculator']]);});}
    return {...m,menus};}
  const menuLinkAttrs=l=>l.type==='url'?`data-menu-url="${esc(l.url)}"`:l.type==='area'?`data-studio="search" data-area="${esc(l.area)}"`:(l.page==='communities'||l.page==='community-detail')?`data-studio="search"`:`data-studio="${esc(l.page)}"`;
  const menuExt=l=>l.type==='url'?' <span class="nav-ext" aria-hidden="true">↗</span>':'';
  // --ovw = the page overlay's width without its scrollbar. Full-width sections use it instead of 100vw (see experience.css).
  let ovwObserver=null;
  function trackOverlayWidth(el){const set=()=>el.style.setProperty('--ovw',el.clientWidth+'px');set();ovwObserver?.disconnect();if('ResizeObserver' in window){ovwObserver=new ResizeObserver(set);ovwObserver.observe(el,{box:'content-box'});}}
  // Header fit: if the menu does not fit between the logo and the header buttons, first hide the name text next to
  // the logo and tighten the menu (hdr-compact); if it still does not fit, switch to the ☰ menu (hdr-burger).
  // Measured live, so it also copes with renamed or added menus from Admin → Website menu and with any browser zoom.
  function fitHeader(){const h=$('#siteHeader'),nav=$('#siteHeader .main-nav'),brand=$('#siteHeader .brand'),acts=$('#siteHeader .header-actions');if(!h||!nav||!brand||!acts)return;
    h.classList.remove('hdr-compact','hdr-burger');if(getComputedStyle(nav).display==='none')return;
    const fits=()=>{const t=[...nav.querySelectorAll(':scope > .nav-dropdown > .nav-trigger')];if(!t.length)return true;const b=brand.getBoundingClientRect(),a=acts.getBoundingClientRect(),f=t[0].getBoundingClientRect(),l=t[t.length-1].getBoundingClientRect();return f.left>=b.right+12&&l.right<=a.left-12&&t.every(x=>x.getBoundingClientRect().height<48);};
    if(fits())return;h.classList.add('hdr-compact');if(fits())return;h.classList.add('hdr-burger');}
  let fitRaf=0;addEventListener('resize',()=>{cancelAnimationFrame(fitRaf);fitRaf=requestAnimationFrame(fitHeader);});
  document.fonts?.ready?.then(()=>fitHeader());
  function renderSiteMenu(){try{renderSiteMenuNow();}finally{try{syncAccountLinks(MockAPI.currentUser());}catch{}}}
  function renderSiteMenuNow(){captureDefaultMenu();const nav=$('#siteHeader .main-nav'),mob=$('#mobileMenu nav');if(!nav||!SITE_MENU.default)return;
    const menu=savedMenu();
    if(!menu||!Array.isArray(menu.menus)){if(nav.dataset.custom){nav.innerHTML=SITE_MENU.defaultHtml;if(mob)mob.innerHTML=SITE_MENU.mobileHtml;delete nav.dataset.custom;refreshAuth();}fitHeader();return;}
    nav.dataset.custom='1';const communityMenu=m=>/communities/i.test(m.label||'')||(m.link&&(m.link.page==='communities'||m.link.page==='community-detail'));const communityItem=i=>i.link&&(i.link.type==='page')&&(i.link.page==='communities'||i.link.page==='community-detail');const shown=menu.menus.filter(m=>!m.hidden&&!communityMenu(m));
    nav.innerHTML=shown.map(m=>{const items=m.items.filter(i=>!i.hidden&&!communityItem(i));
      if(!items.length)return `<div class="nav-dropdown nav-single"><button class="nav-trigger" type="button" ${menuLinkAttrs(m.link)}>${esc(m.label)}${menuExt(m.link)}</button></div>`;
      return `<div class="nav-dropdown"><button aria-haspopup="true" class="nav-trigger" ${menuLinkAttrs(m.link)} type="button">${esc(m.label)}${CHEV}</button><div class="nav-pop">${m.kicker?`<span class="nav-pop-kicker">${esc(m.kicker)}</span>`:''}${items.map(i=>`<button type="button" ${menuLinkAttrs(i.link)}>${esc(i.label)}${menuExt(i.link)}</button>`).join('')}</div></div>`;}).join('');
    if(mob){const tmp=document.createElement('div');tmp.innerHTML=SITE_MENU.mobileHtml;const acct=tmp.querySelector('#mobileAccount'),contact=tmp.querySelector('a[href="#contact"]');
      mob.innerHTML=(acct?acct.outerHTML:'')+shown.map(m=>{const items=m.items.filter(i=>!i.hidden),list=items.length?items:[m];
        return `<span class="mm-group">${esc(m.label)}</span>`+list.map(i=>`<button type="button" ${menuLinkAttrs(i.link)}>${esc(i.label)} <span>↗</span></button>`).join('');}).join('')+(contact?contact.outerHTML:'');}
    refreshAuth();fitHeader();}
  // Filter panels on the search/map bar: when one opens on a desktop-width window, keep it inside the window
  // (it could open past the right edge, and "More filters" opened off the left edge). Phones use a bottom sheet instead.
  function placeFilterPanel(pop){const pan=pop.querySelector(':scope > .hf-panel');if(!pan)return;pan.style.left='';pan.style.right='';pan.style.maxHeight='';
    if(getComputedStyle(pan).position!=='absolute')return;
    const vw=document.querySelector('#studioOverlay')?.clientWidth||document.documentElement.clientWidth,vh=innerHeight,m=12,p=pop.getBoundingClientRect(),r=pan.getBoundingClientRect();
    const want=Math.min(Math.max(r.left,m),Math.max(m,vw-m-r.width));if(Math.abs(want-r.left)>0.5){pan.style.left=Math.round(want-p.left)+'px';pan.style.right='auto';}
    const room=vh-r.top-m;if(r.height>room&&room>160){pan.style.maxHeight=Math.floor(room)+'px';pan.style.overflow='auto';}}
  document.addEventListener('toggle',e=>{const d=e.target;if(d&&d.matches&&d.matches('.hf-pop')&&d.open)placeFilterPanel(d);},true);
  addEventListener('resize',()=>document.querySelectorAll('.hf-pop[open]').forEach(placeFilterPanel),{passive:true});
  // Info tooltips (ⓘ): after one opens, nudge it back inside the window if it would run off an edge.
  /* ⓘ tooltips: shown in one floating box on top of the whole page, so no panel, table or sidebar
     can cut them off. It sits above the icon (below when there is no room) and stays inside the screen. */
  const tipBox=(()=>{const el=document.createElement('div');el.className='sos-tip';el.setAttribute('aria-hidden','true');document.documentElement.classList.add('js-tips');
    const add=()=>document.body.appendChild(el);document.body?add():document.addEventListener('DOMContentLoaded',add);return el;})();
  let tipFor=null;
  function tipShow(info){const src=info.querySelector('.cfg-tip');if(!src)return;tipFor=info;tipBox.innerHTML=src.innerHTML;tipBox.classList.add('is-on');
    const r=info.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=innerHeight,gap=8,w=tipBox.offsetWidth,h=tipBox.offsetHeight;
    let top=r.top-h-gap,below=false;if(top<gap){top=r.bottom+gap;below=true;}if(below&&top+h>vh-gap)top=Math.max(gap,vh-gap-h);
    let left=r.left+r.width/2-w/2;left=Math.max(gap,Math.min(left,vw-gap-w));
    tipBox.style.left=Math.round(left)+'px';tipBox.style.top=Math.round(top)+'px';tipBox.classList.toggle('below',below);
    tipBox.style.setProperty('--arrow',Math.round(Math.max(12,Math.min(w-12,r.left+r.width/2-left)))+'px');}
  function tipHide(){tipFor=null;tipBox.classList.remove('is-on');}
  function tipPlace(e){const info=e.target.closest&&e.target.closest('.cfg-info');if(info){if(info!==tipFor)tipShow(info);return;}if(tipFor&&e.type==='mouseover'&&document.activeElement!==tipFor)tipHide();}
  document.addEventListener('mouseover',tipPlace,{passive:true});document.addEventListener('focusin',tipPlace);
  document.addEventListener('focusout',e=>{if(e.target===tipFor)tipHide();});
  document.addEventListener('mouseout',e=>{if(tipFor&&e.target.closest&&e.target.closest('.cfg-info')===tipFor&&!tipFor.contains(e.relatedTarget)&&document.activeElement!==tipFor)tipHide();},{passive:true});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&tipFor)tipHide();});
  const tipFollow=()=>{if(!tipFor)return;if(!tipFor.isConnected){tipHide();return;}const r=tipFor.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight){tipHide();return;}tipShow(tipFor);};
  document.addEventListener('scroll',tipFollow,{capture:true,passive:true});addEventListener('resize',tipFollow);
  document.addEventListener('click',e=>{if(tipFor&&!(e.target.closest&&e.target.closest('.cfg-info')))tipHide();},true);
  // Outside links in the menu open in a new tab (mailto:/tel: open the mail or phone app).
  document.addEventListener('click',e=>{const u=e.target.closest('[data-menu-url]');if(!u)return;e.preventDefault();e.stopPropagation();const url=u.dataset.menuUrl;
    if(/^https?:/i.test(url))window.open(url,'_blank','noopener');else location.href=url;
    $$('.nav-dropdown').forEach(n=>n.classList.remove('is-open'));const mm=$('#mobileMenu');if(mm?.classList.contains('is-open')){mm.classList.remove('is-open');mm.setAttribute('aria-hidden','true');document.body.classList.remove('menu-open');$('#menuToggle')?.setAttribute('aria-expanded','false');}},true);

  /* ---------- Admin → Website menu: the builder ---------- */
  // Plain page names for the "where it goes" list. A page not named here falls back to its page heading.
  const MB_PAGE_NAMES={'about-agent':'About Janardhan',help:'Help: how to use this site',account:'Sign in / sign up',advanced:'Advanced property search',alerts:'Listing alerts',assumable:'Assumable loans explained + estimator','assumable-loans':'Assumable properties','multi-dwellings':'Multi-family homes','price-changes':'Price changes',blog:'Blog & valley news','buyer-guide':'Buyer resources',calculator:'Mortgage payment calculator','buydown-calculator':'Temporary buydown calculator',amortization:'Amortization calculator','amortization-buydown':'Amortization with buydown','prepaid-interest':'Pre-paid interest calculator','affordability-calculator':'Affordability calculator','cash-to-close':'Cash to close calculator','fha-va-calculator':'FHA and VA loan calculator','refinance-calculator':'Refinance break-even calculator','assumable-calculator':'Assumable vs. new loan calculator','rent-vs-buy':'Rent vs. buy calculator','dscr-calculator':'Investor DSCR calculator',communities:'All communities',contact:'Contact (send a message)',featured:'Featured listings','home-improvements':'Home improvements',map:'Map search','new-construction':'New construction & builder deals','new-home-search':'New home search','new-listings':'Just listed','open-houses':'Open houses',organizer:'Saved homes & searches',rentals:'Turnkey rentals',search:'Search homes','seller-guide':'Seller resources',sold:'Past sales',staging:'Home staging',valuation:'Home valuation'};
  const mbPages=()=>Object.keys(routes).filter(k=>!['admin','article','property-detail','community-detail'].includes(k)).map(k=>[k,MB_PAGE_NAMES[k]||routes[k][1]]).sort((a,b)=>a[1].localeCompare(b[1]));
  const mbAreas=()=>{captureDefaultMenu();const set=new Set(['Las Vegas','Henderson','North Las Vegas','Boulder City',...feedCities().map(c=>c.city)]);(SITE_MENU.default?.menus||[]).forEach(m=>m.items.forEach(i=>{if(i.link.type==='area')set.add(i.link.area);}));return [...set];};
  function mbDraft(){if(!A.mbDraft){captureDefaultMenu();const saved=savedMenu();A.mbDraft=JSON.parse(JSON.stringify({version:1,menus:saved&&Array.isArray(saved.menus)?saved.menus:(SITE_MENU.default?.menus||[])}));A.mbDirty=false;}return A.mbDraft;}
  function mbAt(path){const [t,a,b]=String(path).split(':'),d=mbDraft();return t==='m'?{list:d.menus,idx:+a,obj:d.menus[+a]}:{list:d.menus[+a].items,idx:+b,obj:d.menus[+a].items[+b]};}
  function mbMarkDirty(){A.mbDirty=true;const s=$('[data-action="mb-save"]'),x=$('[data-action="mb-discard"]'),u=$('.mb-unsaved');if(s)s.disabled=false;if(x)x.disabled=false;if(u)u.hidden=false;}
  function mbLinkControl(l,path){const v=l.type==='url'?'url':l.type==='area'?'area:'+l.area:'page:'+l.page,pages=mbPages(),areas=mbAreas();
    const extra=l.type==='page'&&!pages.some(([k])=>k===l.page)?`<option value="page:${esc(l.page)}" selected>${esc(l.page)}</option>`:'';
    return `<span class="mb-link"><select data-mb-link="${path}" aria-label="Where it goes"><optgroup label="Site pages">${extra}${pages.map(([k,t])=>`<option value="page:${esc(k)}" ${v==='page:'+k?'selected':''}>${esc(t)}</option>`).join('')}</optgroup><optgroup label="Search this city">${areas.map(a=>`<option value="area:${esc(a)}" ${v==='area:'+a?'selected':''}>${esc(a)}</option>`).join('')}</optgroup><optgroup label="Other"><option value="url" ${v==='url'?'selected':''}>Outside link (web address)…</option></optgroup></select>${l.type==='url'?`<input type="url" data-mb-url="${path}" value="${esc(l.url||'')}" placeholder="https://…" aria-label="Web address">`:''}</span>`;}
  function mbItemRow(it,i,j,n){const p='i:'+i+':'+j,menus=mbDraft().menus;
    return `<li class="mb-item ${it.hidden?'is-hidden':''}"><span class="mb-order"><button class="adm-link" data-action="mb-move" data-path="${p}" data-dir="-1" ${j?'':'disabled'} aria-label="Move ${esc(it.label)} up">▲</button><button class="adm-link" data-action="mb-move" data-path="${p}" data-dir="1" ${j<n-1?'':'disabled'} aria-label="Move ${esc(it.label)} down">▼</button></span>
      <input class="mb-item-label" data-mb-label="${p}" value="${esc(it.label)}" maxlength="60" aria-label="Item name">${mbLinkControl(it.link,p)}
      <label class="cfg-switch"><input type="checkbox" role="switch" data-mb-show="${p}" ${it.hidden?'':'checked'} aria-label="Show ${esc(it.label)} on the site"><span></span><b>${it.hidden?'Hidden':'Shown'}</b></label>
      ${menus.length>1?`<select class="mb-moveto" data-mb-moveto="${p}" aria-label="Move ${esc(it.label)} to another menu"><option value="">Move to…</option>${menus.map((mm,k)=>k===i?'':`<option value="${k}">${esc(mm.label)}</option>`).join('')}</select>`:''}
      <button class="adm-link danger" data-action="mb-delete" data-path="${p}" aria-label="Delete ${esc(it.label)}">Delete</button></li>`;}
  function mbMenuCard(m,i,n){const p='m:'+i,shownItems=m.items.filter(x=>!x.hidden).length;
    return `<section class="mb-menu ${m.hidden?'is-hidden':''}"><header class="mb-menu-head"><span class="mb-order"><button class="adm-link" data-action="mb-move" data-path="${p}" data-dir="-1" ${i?'':'disabled'} aria-label="Move ${esc(m.label)} left">◀</button><button class="adm-link" data-action="mb-move" data-path="${p}" data-dir="1" ${i<n-1?'':'disabled'} aria-label="Move ${esc(m.label)} right">▶</button></span>
      <label class="mb-field mb-name"><span>Menu name</span><input data-mb-label="${p}" value="${esc(m.label)}" maxlength="60"></label>
      <label class="cfg-switch"><input type="checkbox" role="switch" data-mb-show="${p}" ${m.hidden?'':'checked'} aria-label="Show the ${esc(m.label)} menu on the site"><span></span><b>${m.hidden?'Hidden':'Shown'}</b></label>
      <small class="adm-muted">${shownItems} of ${m.items.length} item${m.items.length===1?'':'s'} shown</small>
      <button class="adm-link danger" data-action="mb-delete" data-path="${p}">Delete menu</button></header>
      <div class="mb-menu-meta"><label class="mb-field"><span>Clicking the menu name opens</span>${mbLinkControl(m.link,p)}</label><label class="mb-field"><span>Small heading in the dropdown (optional)</span><input data-mb-kicker="${p}" value="${esc(m.kicker||'')}" maxlength="80"></label></div>
      <ol class="mb-items">${m.items.map((it,j)=>mbItemRow(it,i,j,m.items.length)).join('')||'<li class="adm-muted mb-empty">No items, so this menu shows as a single link with no dropdown.</li>'}</ol>
      <button class="adm-link mb-add-item" data-action="mb-add-item" data-path="${p}">+ Add item</button></section>`;}
  function admMenu(){const d=mbDraft(),saved=MockAPI.getSiteMenu?MockAPI.getSiteMenu():null;
    return `<div class="mb-bar"><p>${saved?`The site uses a <b>custom menu</b>, last saved by ${esc(saved.updatedBy||'an admin')} · ${esc(when(saved.updatedAt))}.`:'The site uses the <b>default menu</b>.'} Edits go live for everyone when you click <b>Save menu</b>. Hidden menus and items stay in this list but do not show on the site. The same menu drives the phone menu. The header has room for about 7 short menu names; longer names wrap or crowd the logo.</p>
      <div class="mb-actions"><span class="mb-unsaved" ${A.mbDirty?'':'hidden'}>Unsaved changes</span><button class="adm-mini rv-go" data-action="mb-save" ${A.mbDirty?'':'disabled'}>Save menu</button><button class="adm-link" data-action="mb-discard" ${A.mbDirty?'':'disabled'}>Discard changes</button><button class="adm-link danger" data-action="mb-reset" ${saved?'':'disabled'}>Reset to default</button></div></div>
      <div class="mb-preview" aria-label="Preview of the header menu"><small>Preview</small>${d.menus.filter(m=>!m.hidden).map(m=>`<span>${esc(m.label)}${m.items.some(x=>!x.hidden)?' <i>▾</i>':''}</span>`).join('')||'<em>No menus shown</em>'}</div>
      ${d.menus.map((m,i)=>mbMenuCard(m,i,d.menus.length)).join('')}
      <button class="adm-mini mb-add-menu" data-action="mb-add-menu">+ Add menu</button>`;}
  // Renaming only refreshes the preview strip (a full redraw here would remove the input while it is being typed in or blurred).
  function mbRefreshPreview(){const el=$('.mb-preview');if(!el)return;const d=mbDraft();el.innerHTML='<small>Preview</small>'+(d.menus.filter(m=>!m.hidden).map(m=>`<span>${esc(m.label)}${m.items.some(x=>!x.hidden)?' <i>▾</i>':''}</span>`).join('')||'<em>No menus shown</em>');}
  async function mbAction(action,t){
    if(action==='mb-save'){t.disabled=true;const res=await MockAPI.saveSiteMenu(mbDraft());if(!res||res.ok===false){t.disabled=false;feedback(res&&res.error||'The menu was not saved.');return true;}A.mbDraft=null;A.mbDirty=false;renderSiteMenu();paint();feedback('Menu saved. It is live on the site.');return true;}
    if(action==='mb-discard'){if(!confirm('Discard your unsaved menu changes?'))return true;A.mbDraft=null;A.mbDirty=false;paint();return true;}
    if(action==='mb-reset'){if(!confirm('Go back to the original menu? Your custom menu will be removed from the site.'))return true;const res=await MockAPI.resetSiteMenu();if(res&&res.ok===false){feedback(res.error);return true;}A.mbDraft=null;A.mbDirty=false;renderSiteMenu();paint();feedback('The site is back on the default menu.');return true;}
    if(action==='mb-move'){const at=mbAt(t.dataset.path),to=at.idx+Number(t.dataset.dir);if(to<0||to>=at.list.length)return true;[at.list[at.idx],at.list[to]]=[at.list[to],at.list[at.idx]];A.mbDirty=true;paint();return true;}
    if(action==='mb-delete'){const at=mbAt(t.dataset.path),isMenu=String(t.dataset.path).startsWith('m:');
      if(isMenu&&mbDraft().menus.length===1){feedback('Keep at least one menu. Hide it instead.');return true;}
      if(!confirm(isMenu?`Delete the "${at.obj.label}" menu${at.obj.items.length?` and its ${at.obj.items.length} item${at.obj.items.length===1?'':'s'}`:''}? You can hide it instead to keep it for later.`:`Delete "${at.obj.label}"?`))return true;
      at.list.splice(at.idx,1);A.mbDirty=true;paint();return true;}
    if(action==='mb-add-menu'){const d=mbDraft();d.menus.push({id:mbId(),label:'New menu',kicker:'',link:{type:'page',page:'contact'},hidden:false,items:[]});A.mbDirty=true;paint();const inputs=$$('[data-mb-label^="m:"]');const last=inputs[inputs.length-1];last?.focus();last?.select();return true;}
    if(action==='mb-add-item'){const at=mbAt(t.dataset.path);at.obj.items.push({id:mbId(),label:'New item',link:{type:'page',page:'contact'},hidden:false});A.mbDirty=true;paint();const idx=mbDraft().menus.indexOf(at.obj),el=$(`[data-mb-label="i:${idx}:${at.obj.items.length-1}"]`);el?.focus();el?.select();return true;}
    return false;}
  function mbInput(e){const el=e.target;
    if(el.dataset.mbLabel!==undefined||el.dataset.mbKicker!==undefined||el.dataset.mbUrl!==undefined){const key=el.dataset.mbLabel!==undefined?'label':el.dataset.mbKicker!==undefined?'kicker':'url',at=mbAt(el.dataset.mbLabel??el.dataset.mbKicker??el.dataset.mbUrl);
      if(key==='url')at.obj.link={type:'url',url:el.value.trim()};else at.obj[key]=el.value;mbMarkDirty();if(key==='label')mbRefreshPreview();return true;}
    if(e.type!=='change')return el.matches('[data-mb-link],[data-mb-show],[data-mb-moveto]');
    if(el.dataset.mbLink!==undefined){const at=mbAt(el.dataset.mbLink),v=el.value;at.obj.link=v==='url'?{type:'url',url:at.obj.link.type==='url'?at.obj.link.url:''}:v.startsWith('area:')?{type:'area',area:v.slice(5)}:{type:'page',page:v.slice(5)};A.mbDirty=true;paint();if(v==='url')$(`[data-mb-url="${el.dataset.mbLink}"]`)?.focus();return true;}
    if(el.dataset.mbShow!==undefined){const at=mbAt(el.dataset.mbShow);at.obj.hidden=!el.checked;A.mbDirty=true;paint();return true;}
    if(el.dataset.mbMoveto!==undefined){if(el.value==='')return true;const at=mbAt(el.dataset.mbMoveto),target=mbDraft().menus[Number(el.value)];if(target){at.list.splice(at.idx,1);target.items.push(at.obj);A.mbDirty=true;paint();feedback(`Moved to ${target.label}.`);}return true;}
    return false;}

  /* ---------- Admin dashboard ---------- */
  const A=state.adm={tab:'overview',range:30,q:'',city:'',assum:'',loan:'',ver:'',status:'',edit:null,leadQ:'',leadSt:'',leadSrc:'',userQ:'',userRole:'',coll:'assumable_data',taskQ:'',taskSt:'open',taskPri:'',taskOwner:'',taskCat:'',taskEdit:null,taskView:(()=>{try{const v=localStorage.getItem('sos-task-view');return ['group','board'].includes(v)?v:'full';}catch{return 'full';}})(),taskBoardBy:(()=>{try{return localStorage.getItem('sosTaskBoardBy')||'due';}catch{return 'due';}})(),taskShut:new Set(),mbDraft:null,mbDirty:false,rvQ:'',rvSt:'',rvType:'',rvField:'',rvVer:'',rvMail:'',rvPick:new Set(),rvLast:'',cfgQ:'',cfgDirty:new Set(),scanStarted:false};
  Object.assign(A,{trQ:'',trSt:'open',trConf:'',trEdit:null,pcQ:'',pcDir:'',pcCity:'',pcAll:false,pcTypo:'',imp:null,lpQ:'',lpYear:'',lpChannel:'',lpJana:'',lpNeetha:'',loanPayEdit:null,loanPayPrefill:null,cpQ:'',cpYear:'',cpJana:'',cpNeetha:'',payEdit:null,payPrefill:null,chQ:'',chYear:'',chSide:'',chFin:'',closedEdit:null,closedPrefill:null,clQ:'',clYear:'',clType:'',clPurpose:'',clLo:'',loanEdit:null,loanPrefill:null,rfQ:'',rfSt:'active',rfSrc:'',rfNew:null,rtEdit:null,rtHist:'',lsQ:'',lsYear:'',lsType:'',lsReason:'',lostEdit:null,lostPrefill:null,brQ:'',brSt:'open',brBuilder:'',brProg:'',brEdit:null,brPaste:false,brSrc:false,brSrcEdit:null,brScan:null});
  const fmtN=n=>Number(n).toLocaleString('en-US');
  const delta=(cur,prev)=>{if(!prev)return '';const d=(cur-prev)/prev*100;return `<em class="${d>=0?'up':'down'}">${d>=0?'▲':'▼'} ${Math.abs(d).toFixed(1)}%</em>`;};
  function lineChart(rows,keys){const W=760,H=230,P=[18,14,26,40],max=Math.max(1,...rows.flatMap(r=>keys.map(([k])=>r[k])))*1.12,x=i=>P[3]+i*(W-P[1]-P[3])/Math.max(1,rows.length-1),y=v=>P[0]+(H-P[0]-P[2])*(1-v/max);
    const grid=[0,.25,.5,.75,1].map(t=>`<line x1="${P[3]}" x2="${W-P[1]}" y1="${y(max*t)}" y2="${y(max*t)}"/><text x="${P[3]-8}" y="${y(max*t)+4}" text-anchor="end">${fmtN(Math.round(max*t))}</text>`).join('');
    const step=Math.ceil(rows.length/6),labels=rows.map((r,i)=>i%step===0||i===rows.length-1?`<text x="${x(i)}" y="${H-6}" text-anchor="${i===rows.length-1?'end':i===0?'start':'middle'}">${new Date(r.date+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric'})}</text>`:'').join('');
    const lines=keys.map(([k,,c],j)=>{const pts=rows.map((r,i)=>`${x(i).toFixed(1)},${y(r[k]).toFixed(1)}`).join(' ');return `${j===0?`<polygon points="${P[3]},${y(0)} ${pts} ${W-P[1]},${y(0)}" fill="url(#admFill)"/>`:''}<polyline points="${pts}" stroke="${c}"/>`;}).join('');
    return `<svg class="adm-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${keys.map(k=>k[1]).join(' and ')} per day"><defs><linearGradient id="admFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#c9a24e" stop-opacity=".28"/><stop offset="1" stop-color="#c9a24e" stop-opacity="0"/></linearGradient></defs><g class="g">${grid}</g><g class="l">${labels}</g><g class="s">${lines}</g></svg>`;}
  const bars=list=>{if(!list.length)return '<p class="adm-empty">Nothing in this period yet.</p>';const max=Math.max(1,...list.map(x=>x[1]));return `<ul class="adm-bars">${list.map(([l,v,sub])=>`<li><span>${esc(l)}</span><b>${fmtN(v)}${sub?` <small>${esc(sub)}</small>`:''}</b><i style="--w:${(v/max*100).toFixed(1)}%"></i></li>`).join('')}</ul>`;};
  function admOverview(){const rows=MockAPI.getAnalytics(A.range),cur=rows.slice(-A.range),prev=rows.slice(0,rows.length-A.range),sum=(rs,k)=>rs.reduce((s,r)=>s+r[k],0);
    const ls=MockAPI.listings,as=ls.filter(h=>h.assumable),ver=as.filter(h=>(h.verified||[]).includes('Loan verified')),need=as.filter(h=>!(h.verified||[]).includes('Loan verified'));
    const leads=MockAPI.getLeads(),visitors=sum(cur,'visitors'),prevVisitors=sum(prev,'visitors'),conv=visitors?sum(cur,'leads')/visitors*100:0,convP=prevVisitors?sum(prev,'leads')/prevVisitors*100:0;
    const pageName={'home':'Homepage','search':'Home finder','advanced':'Home finder','map':'Map search','property-detail':'Property pages','communities':'Community guides','community-detail':'Community guides','valuation':'Home valuation','assumable':'Assumable homes','assumable-loans':'Assumable properties','multi-dwellings':'Multi-family homes','price-changes':'Price changes','rentals':'Turnkey rentals','new-construction':'New construction','new-home-search':'New home search','organizer':'Saved homes','blog':'Blog','article':'Blog','account':'Account','admin':'Admin','alerts':'Listing alerts','contact':'Contact','calculator':'Mortgage payment calculator','buydown-calculator':'Temporary buydown calculator','amortization':'Amortization calculator','amortization-buydown':'Amortization with buydown','prepaid-interest':'Pre-paid interest calculator','affordability-calculator':'Affordability calculator','cash-to-close':'Cash to close calculator','fha-va-calculator':'FHA and VA loan calculator','refinance-calculator':'Refinance break-even calculator','assumable-calculator':'Assumable vs. new loan calculator','rent-vs-buy':'Rent vs. buy calculator','dscr-calculator':'Investor DSCR calculator','featured':'Featured listings','new-listings':'Just listed','open-houses':'Open houses','sold':'Past sales','about-agent':'About'};
    const inRange=new Set(cur.map(r=>r.date));
    const events=MockAPI.getEvents().filter(e=>inRange.has(MockAPI.localDay(e.at)));
    const pages={};events.filter(e=>e.type==='view').forEach(e=>{const name=pageName[e.route]||e.route||'Other';pages[name]=(pages[name]||0)+1;});
    const views={};events.filter(e=>e.type==='view'&&e.route==='property-detail'&&e.id).forEach(e=>{views[e.id]=(views[e.id]||0)+1;});
    const topHomes=ls.map(h=>[h.name,views[h.id]||0,h.assumable?`${h.loanType||'Assumable'} ${pct(h.assumableRate)}`:'']).filter(row=>row[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,5);
    const src={};leads.filter(l=>inRange.has(MockAPI.localDay(l.submittedAt))).forEach(l=>{src[l.source||'other']=(src[l.source||'other']||0)+1;});
    const pv=sum(cur,'views');
    const kpi=(label,val,d,sub='')=>`<article class="adm-kpi"><span>${label}</span><strong>${val}</strong><p>${d}${sub?` <small>${sub}</small>`:''}</p></article>`;
    return `${twofaNudge(MockAPI.currentUser())}${pushNudge()}${taskPriBoxes(MockAPI.getTasks()||[])}${licPanel()}${ovContactsPanels()}${rfOverviewPanel()}<div class="adm-kpis">${kpi('Visitors',fmtN(sum(cur,'visitors')),delta(sum(cur,'visitors'),sum(prev,'visitors')),'vs previous period')}${kpi('Page views',fmtN(pv),delta(pv,sum(prev,'views')))}${kpi('Leads',fmtN(sum(cur,'leads')),delta(sum(cur,'leads'),sum(prev,'leads')),`${leads.filter(l=>l.status==='New').length} new in inbox`)}${kpi('Lead conversion',conv.toFixed(2)+'%',delta(conv,convP))}${kpi('Assumable listings',`${as.length}<small>/${ls.length}</small>`,`<em class="up">${as.length?pct(Math.min(...as.map(h=>h.assumableRate))):'—'}</em>`,'lowest rate')}${kpi('Loan-verified',`${ver.length}<small>/${as.length}</small>`,need.length?`<em class="down">${need.length} need review</em>`:'<em class="up">All verified</em>')}</div>
      <div class="adm-row"><section class="adm-panel wide"><header><h3>Traffic</h3><div class="adm-legend"><span style="--c:#c9a24e">Visitors</span><span style="--c:#4f7cac">Searches</span><span style="--c:#1f7a52">Saves</span></div></header>${lineChart(cur,[['visitors','Visitors','#c9a24e'],['searches','Searches','#4f7cac'],['saves','Saves','#1f7a52']])}</section>
        <section class="adm-panel"><header><h3>Needs verification</h3><button data-action="adm-tab" data-tab="listings" data-ver="no">View all ↗</button></header>${need.length?`<ul class="adm-todo">${need.map(h=>`<li><img src="${esc(h.image)}" alt=""><div><b>${esc(h.name)}</b><span>${esc(h.loanType)} · ${pct(h.assumableRate)} · ${usd(h.loanBalance)} balance</span></div><button class="adm-mini" data-action="adm-quick-verify" data-id="${h.id}">${ICON.check}Verify</button></li>`).join('')}</ul>`:'<p class="adm-empty">Every assumable listing has a verified loan.</p>'}</section></div>
      <div class="adm-row three"><section class="adm-panel"><header><h3>Top pages</h3></header>${bars(Object.entries(pages).sort((a,b)=>b[1]-a[1]))}</section><section class="adm-panel"><header><h3>Most viewed homes</h3></header>${bars(topHomes)}</section><section class="adm-panel"><header><h3>Inbox leads by source</h3><button data-action="adm-tab" data-tab="leads">Inbox ↗</button></header>${bars(Object.entries(src).sort((a,b)=>b[1]-a[1]).map(([k,v])=>{const t=k.replace(/-/g,' ');return [t[0].toUpperCase()+t.slice(1),v];}))}</section></div>
      <section class="adm-panel"><header><h3>Recent leads</h3><button data-action="adm-tab" data-tab="leads">All leads ↗</button></header>${leadTable(leads.slice(0,5),true)}</section>`;}
  function listingFilters(){const sel=(k,list)=>list.map(([v,l])=>`<option value="${esc(v)}" ${String(A[k])===String(v)?'selected':''}>${esc(l)}</option>`).join('');
    return `<form class="adm-filters" id="admListFilters"><label class="adm-search"><input name="q" value="${esc(A.q)}" placeholder="Search name, listing #, subdivision…" aria-label="Search listings"></label>
      <select name="city" aria-label="City">${sel('city',[['','All cities'],...feedCities().map(c=>[c.city,c.city])])}</select>
      <select name="assum" aria-label="Assumable">${sel('assum',[['','Assumable: any'],['yes','Assumable'],['no','Not assumable']])}</select>
      <select name="loan" aria-label="Loan type">${sel('loan',[['','Any loan'],['FHA','FHA'],['VA','VA'],['USDA','USDA']])}</select>
      <select name="ver" aria-label="Verification">${sel('ver',[['','Verification: any'],['yes','Loan verified'],['no','Not verified']])}</select>
      <select name="status" aria-label="Status">${sel('status',[['','Any status'],['Active','Active'],['Pending','Pending'],['Sold','Sold']])}</select>
      <button type="button" class="adm-link" data-action="adm-clear">Reset</button></form>`;}
  const sourceHomes=()=>[...MockAPI.listings,...(MockAPI.soldListings||[])];
  const admListings=()=>sourceHomes().filter(h=>{const q=A.q.toLowerCase(),v=(h.verified||[]).includes('Loan verified');return (!q||[h.name,h.reference,h.subdivision,h.city].join(' ').toLowerCase().includes(q))&&(!A.city||h.city===A.city)&&(!A.assum||(A.assum==='yes')===!!h.assumable)&&(!A.loan||(h.assumable&&h.loanType===A.loan))&&(!A.ver||(A.ver==='yes')===v)&&(!A.status||h.status===A.status);});
  function editRow(h){const fields=MockAPI.customFields(),vals=h.customValues||{},draft=A.draft&&A.draft.id===h.id?A.draft:null;
    const pick=(name,fallback)=>draft&&Object.prototype.hasOwnProperty.call(draft.data,name)?draft.data[name]:fallback;
    const on=draft?!!draft.on:(A.forceAssume===h.id||!!h.assumable);
    const program=fields.find(f=>f.name==='Loan program');
    const programVal=program?pick('cf-'+program.id, vals[program.id]||''):'';
    const programs=[...new Set(['FHA','VA','USDA',programVal].filter(Boolean))];
    const inputFor=f=>{const v=pick('cf-'+f.id, vals[f.id]||'');if(f.type==='yes_no')return `<select name="cf-${f.id}"><option value="">—</option>${['Yes','No','Not known'].map(o=>`<option value="${o}" ${v===o?'selected':''}>${o}</option>`).join('')}</select>`;if(f.type==='amount')return `<input name="cf-${f.id}" type="number" min="0" step="any" value="${esc(v)}">`;return `<input name="cf-${f.id}" value="${esc(v)}">`;};
    const extras=fields.filter(f=>f.name!=='Loan program'),cats=MockAPI.customCategories();
    const rate=pick('assumableRate', h.assumableRate!=null?Number(h.assumableRate).toFixed(3):''),bal=pick('loanBalance', h.loanBalance!=null?h.loanBalance:''),down=pick('downPayment', h.downPayment!=null?h.downPayment:''),term=draft&&('loanTermY' in draft.data||'loanTermM' in draft.data)?(String(draft.data.loanTermY||'').trim()||String(draft.data.loanTermM||'').trim()?(Number(draft.data.loanTermY)||0)*12+(Number(draft.data.loanTermM)||0):''):(h.loanTermMonths!=null?h.loanTermMonths:''),rental=pick('rentalRestrictions', h.rentalRestrictions||'Not known'),nonVa=pick('nonVaBuyers', h.nonVaBuyers||'Not known'),piti=pick('monthlyPayment', h.monthlyPayment!=null?h.monthlyPayment:'');
    return `<tr class="adm-edit-row"><td colspan="9"><form class="adm-edit" id="admEditForm" data-id="${h.id}">
      <fieldset><legend>Assumable loan</legend><label class="adm-switch"><input type="checkbox" name="assumable" data-assumable-toggle ${on?'checked':''}><span></span>${h.assumable?'This home is assumable. Turn this off and save to remove the loan.':'Turn this on to make the home assumable, then fill in the loan.'}</label>
        <div class="adm-assume-body" ${on?'':'hidden'}><div class="adm-edit-grid">${program?field('cf-'+program.id,'Loan program',`<select><option value="">—</option>${programs.map(o=>`<option value="${esc(o)}" ${programVal===o?'selected':''}>${esc(o)}</option>`).join('')}</select>`):''}${field('assumableRate','Assumable interest rate',`<input type="number" step="any" min="0" value="${esc(rate)}" placeholder="2.875">`)}${field('loanBalance','Remaining balance',`<input type="number" step="any" min="0" value="${esc(bal)}" placeholder="Amount">`)}${field('downPayment','Down payment required <small class="adm-muted">list price − remaining balance</small>',`<input type="number" readonly tabindex="-1" class="is-calc" data-price="${esc(h.price||'')}" value="${esc(downCalc(h.price,bal))}">`)}${field('rentalRestrictions','Rental restrictions',`<select>${['Not known','Yes','No'].map(o=>`<option value="${o}" ${rental===o?'selected':''}>${o}</option>`).join('')}</select>`)}${field('monthlyPayment','Monthly payment (PITI)',`<input type="number" step="0.01" min="0" value="${esc(piti)}" placeholder="Seller’s actual payment" title="Principal, interest, taxes and insurance (and any MI). Used in the assumption vs new loan comparison.">`)}${field('nonVaBuyers','Non-VA buyers accepted',`<select title="For VA loans: will the seller let a buyer who is not a veteran assume the loan?">${['Not known','Yes','No'].map(o=>`<option value="${o}" ${nonVa===o?'selected':''}>${o}</option>`).join('')}</select>`)}${`<div class="studio-field">Balance loan term${termBoxes('loanTerm',term,false)}</div>`}</div>
        <p class="studio-form-note">Price, beds, and photos stay on the Trestle feed (${esc(h.listingKey)} · ${esc(h.status)}). Save stores this loan exactly as you fill it in. An empty amount clears that box.</p></div></fieldset>
      <fieldset class="adm-assume-body" ${on?'':'hidden'}><legend>Custom fields for this loan</legend><div class="adm-edit-grid">${extras.map(f=>field('cf-'+f.id,f.name,inputFor(f))).join('')||'<p class="adm-empty">No extra fields yet.</p>'}</div>
        <div class="adm-add-field"><label>New field<input name="newFieldName" placeholder="Field name" aria-label="New field name"></label><label>Type<select name="newFieldType" aria-label="New field type"><option value="text">Text</option><option value="amount">Amount</option><option value="yes_no">Yes / No / Not known</option></select></label><label>Category<select name="newFieldCategory" aria-label="New field category"><option value="">No category</option>${cats.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}${c.badge?' · '+esc(c.badge):''}</option>`).join('')}</select></label><button type="button" class="studio-btn secondary" data-action="adm-add-field">Add field</button></div>
        <p class="studio-form-note">Add a field here, fill its value for this home, then save. The field is available on every assumable loan. A category with a badge, such as Verified, shows on the public card when that field has a value.</p></fieldset>
      <div class="adm-edit-actions"><button class="studio-btn" type="submit">Save assumable loan</button><button type="button" class="studio-btn secondary" data-action="adm-edit" data-id="">Cancel</button>${MockAPI.isEdited(h.id)?`<button type="button" class="adm-link danger" data-action="adm-reset-listing" data-id="${h.id}">Revert to original data</button>`:''}<button type="button" class="adm-link" data-property="${h.id}">View public page ↗</button></div></form></td></tr>`;}
  function importPanel(){const log=A.imports||[];
    return `<section class="adm-import-box"><div><h3>Upload Excel</h3><p><b>Required:</b> Listing key, such as GLVAR24001, or Listing number, such as 24001. It has to match a home in the Trestle feed.</p><p><b>Required to keep the home assumable:</b> Interest rate.</p><p><b>Optional:</b> Assumable (Yes or No), Remaining balance, Down payment, Rental restrictions (Yes, No, or Not known), Non-VA buyers accepted (Yes, No, or Not known), Monthly payment (PITI), Loan term months, Loan program (FHA, VA, or USDA). Assumable = No removes the loan.</p></div><div class="adm-import-actions"><button type="button" class="studio-btn" data-action="adm-excel-pick">Upload Excel</button><button type="button" class="adm-link" data-action="adm-excel-template">Download template</button><input id="admExcel" type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></div>${log.length?`<ul class="adm-import-log">${log.map(r=>`<li class="${esc(r.state)}"><b>Row ${r.row}</b> ${esc(r.label)} <span>${esc(r.detail)}</span></li>`).join('')}</ul>`:''}</section>`;}
  const adminLookup=()=>{const text=String(A.q||'').trim();return /^\d+$/.test(text)||/^[A-Za-z0-9-]{8,}$/.test(text)?text:'';};
  const adminListKey=()=>JSON.stringify({page:A.listPage||1,city:A.city||'',status:A.status||'',lookup:adminLookup()});
  function adminQuery(){const page=A.listPage||1,q=new URLSearchParams({browse:'1',top:String(MARKET_PAGE),skip:String((page-1)*MARKET_PAGE)});if(A.city)q.set('city',A.city);if(A.status)q.set('status',A.status);const text=adminLookup();if(/^\d+$/.test(text))q.set('listingId',text);else if(text)q.set('key',text);return q;}
  async function ensureAdminList(){if(!DataPorts.liveFeed||state.route!=='admin'||A.tab!=='listings')return;const key=adminListKey();if(A.admList&&A.admList.key===key)return;const seq=A.listSeq=(A.listSeq||0)+1;let next={key,total:0,homes:[],error:true};
    try{const data=await fetch('/api/listings?'+adminQuery()).then(r=>r.json());if(seq!==A.listSeq)return;if(data&&data.live)next={key,total:Number(data.total)||0,homes:DataPorts.homesFrom(data.properties,data.media,data.openHouses)};}catch{if(seq!==A.listSeq)return;}
    A.admList=next;if(seq===A.listSeq&&state.route==='admin'&&A.tab==='listings')paintAdm();}
  function adminPager(total){const pages=Math.max(1,Math.ceil((Number(total)||0)/MARKET_PAGE));if(pages<2)return '';const p=Math.min(A.listPage||1,pages);return `<nav class="studio-pager" aria-label="Listing pages">${pgFirst(p,'adm-page')}<button type="button" data-adm-page="${p-1}" ${p===1?'disabled':''} aria-label="Previous page">←</button>${pageJump(p,pages,'adm-page')}<button type="button" data-adm-page="${p+1}" ${p===pages?'disabled':''} aria-label="Next page">→</button>${pgLast(p,pages,'adm-page')}</nav>`;}
  function listingRows(){const live=!!DataPorts.liveFeed,ready=live&&A.admList&&A.admList.key===adminListKey();if(live&&!ready)return {loading:true,ls:[],total:0};const pool=live?A.admList.homes:sourceHomes();const q=A.q.toLowerCase(),text=String(A.q||'').trim(),sent=live&&(/^\d+$/.test(text)||/^[A-Za-z0-9-]{8,}$/.test(text));const ls=pool.filter(h=>{const v=(h.verified||[]).includes('Loan verified');return (!q||sent||[h.name,h.reference,h.subdivision,h.city].join(' ').toLowerCase().includes(q))&&(live||!A.city||h.city===A.city)&&(live||!A.status||h.status===A.status)&&(!A.assum||(A.assum==='yes')===!!h.assumable)&&(!A.loan||(h.assumable&&h.loanType===A.loan))&&(!A.ver||(A.ver==='yes')===v);});return {loading:false,ls,total:live?A.admList.total:sourceHomes().length,live};}
  function listingTable(){const pack=listingRows(),ls=pack.ls,total=pack.total;if(pack.loading)return `${importPanel()}<p class="adm-empty">Loading listings from Trestle…</p>`;
    return `${importPanel()}<p class="adm-foot">Use Edit on the right to mark a home assumable, remove the loan, or change the rate and other fields.</p><div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Home</th><th>City</th><th>Price</th><th>Status</th><th>Assumable loan</th><th title="Which remarks mention the assumable loan">Remarks</th><th>Payment</th><th>Verification</th><th></th></tr></thead><tbody>
      ${ls.map(h=>{const L=loanOf(h),tags=h.verified||[],open=A.edit===h.id;return `<tr class="adm-row-hit ${open?'is-editing':''}" data-action="adm-edit" data-id="${open?'':h.id}"><td><div class="adm-home"><img src="${esc(h.image)}" alt=""><span><b>${esc(h.name)}</b><small>${esc(h.reference)} · ${esc(h.subdivision||'')}${MockAPI.isEdited(h.id)?' · <i>edited</i>':''}</small></span></div></td><td>${esc(h.city)}</td><td>${usd(h.price)}</td><td><span class="adm-st st-${esc(String(h.status).toLowerCase())}">${esc(h.status)}</span></td>
        <td>${h.assumable?`<span class="adm-loan"><b>${esc(h.loanType||'Assumable')}</b>${pct(h.assumableRate)}<small>${h.loanBalance?usd(h.loanBalance):'—'}${asLtv(h)!=null?` · LTV ${+asLtv(h).toFixed(1)}%`:''}${h.loanTermMonths?` · ${asTerm(h.loanTermMonths)}`:''}${h.downPayment!=null?` · ${usd(h.downPayment)} down`:''} · rental ${esc(h.rentalRestrictions||'Not known')}</small></span>`:h.assumableHeld?`<span class="adm-muted">Held for review · ${esc(h.reviewStatus)}</span>`:'<span class="adm-muted">—</span>'}</td><td>${(()=>{const rv=reviewByKey(h.listingKey);return rv?rmkTag(rv.matched_field):h.assumable?'<span class="adm-muted" title="Marked assumable by hand, not found in the remarks">By hand</span>':'<span class="adm-muted">—</span>';})()}</td><td>${h.assumable&&h.loanBalance&&h.assumableRate!=null?`${usd(Math.round(L.pay))}<small class="adm-muted">/mo</small>`:'<span class="adm-muted">—</span>'}</td>
        <td><div class="adm-tags">${tags.length?tags.map(t=>`<span class="${t==='Loan verified'?'key':''}">${esc(t)}</span>`).join(''):'<span class="none">No tags</span>'}</div></td><td class="adm-edit-col"><button type="button" class="adm-mini" data-action="adm-edit" data-id="${open?'':h.id}">${open?'Close':'Edit'}</button></td></tr>${open?editRow(h):''}`;}).join('')||'<tr><td colspan="9" class="adm-empty">No listings match these filters.</td></tr>'}
      </tbody></table></div>${pack.live?adminPager(total):''}<p class="adm-foot">${pack.live?`${ls.length} on this page · ${Number(total).toLocaleString()} listings in the feed`:`${ls.length} of ${total} listings`} · loan edits are saved in the database. Prices and photos stay on the Trestle feed.</p>`;}
  function leadTable(ls,compact=false){return `<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Received</th><th>Name</th><th>Interest</th><th>Home</th>${compact?'':'<th>Message</th><th>Source</th>'}<th>Status</th></tr></thead><tbody>${ls.map(l=>`<tr><td>${esc(new Date(l.submittedAt).toLocaleDateString('en-US',{month:'short',day:'numeric'}))}<small class="adm-muted">${esc(new Date(l.submittedAt).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}))}</small></td><td><b>${esc(l.name||'—')}</b><small class="adm-muted">${esc(l.email||'')}${l.phone?' · '+esc(l.phone):''}</small></td><td>${esc(l.intent||'info')}</td><td>${esc(l.home||'—')}</td>${compact?'':`<td class="adm-msg">${esc(l.message||'')}</td><td>${esc(String(l.source||'').replace(/-/g,' '))}${l.sample?' <small class="adm-muted">sample</small>':''}</td>`}<td><select class="adm-lead-st st-${esc(l.status.toLowerCase().replace(/\s+/g,'-'))}" data-lead="${esc(l.id)}" aria-label="Stage">${MockAPI.LEAD_STATUSES.map(s=>`<option ${s===l.status?'selected':''}>${s}</option>`).join('')}</select></td></tr>`).join('')||`<tr><td colspan="${compact?5:7}" class="adm-empty">No contacts match.</td></tr>`}</tbody></table></div>`;}
  /* ======================= CRM (admin → CRM tab) ======================= */
  Object.assign(A,{taskLead:'',taskDue:'',crmTxn:'',crmQ:'',crmStage:'',crmType:'',crmSrc:'',crmTag:'',crmHeat:'',crmOwner:'',crmKind:'',crmShow:'active',crmSort:'activity',crmIns:''});try{A.crmInsHide=localStorage.getItem('crmInsHide')==='1';}catch{}
  const C={view:'dashboard',lead:null,data:null,loading:false,sel:new Set(),add:false,dupe:null,draft:{},tl:'all',kind:'call',star:false,imports:null};
  const crmHomes=()=>[...MockAPI.listings,...(MockAPI.soldListings||[])];
  const crmHome=id=>crmHomes().find(h=>h.id===Number(id));
  const crmToday=()=>MockAPI.localDay(new Date());
  const crmDay=v=>v?MockAPI.localDay(v.length===10?v+'T12:00:00':v):'';
  const crmRel=v=>{if(!v)return '—';const ms=Date.now()-Date.parse(v);if(Number.isNaN(ms))return '—';const m=Math.round(ms/60000);if(m<1)return 'just now';if(m<60)return m+' min ago';const h=Math.round(m/60);if(h<24)return h+' h ago';const d=Math.round(h/24);if(d<31)return d+' d ago';return new Date(v).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});};
  const crmDate=v=>v?new Date(v.length===10?v+'T12:00:00':v).toLocaleDateString('en-US',{month:'short',day:'numeric'}):'';
  const crmDue=l=>{if(!l.nextFollowUp)return '<span class="adm-muted">—</span>';const t=crmToday(),late=l.nextFollowUp<t,now=l.nextFollowUp===t;return `<span class="crm-due ${late?'late':now?'today':''}">${late?'Overdue · ':now?'Today · ':''}${esc(crmDate(l.nextFollowUp))}</span>`;};
  const crmHeat=l=>`<span class="crm-heat h-${slug(l.heat||'Cold')}" title="Engagement score ${l.score||0} of 100: ${l.views||0} views, ${l.saves||0} saved homes, ${l.searches||0} searches, ${l.alerts||0} alerts, ${l.inquiries||1} inquiries in the last 90 days">${esc(l.heat||'Cold')} <b>${l.score||0}</b></span>`;
  const crmStageSel=l=>`<select class="adm-lead-st st-${slug(l.status)}" data-lead="${esc(l.id)}" aria-label="Stage for ${esc(l.name||l.email)}">${MockAPI.LEAD_STATUSES.map(s=>`<option ${s===l.status?'selected':''}>${s}</option>`).join('')}</select>`;
  const crmTags=l=>(l.tags||[]).map(t=>`<span class="crm-tag">${esc(t)}</span>`).join('');
  const crmOwners=()=>[...new Set([...(MockAPI.TASK_OWNERS||[]),...MockAPI.getUsers().filter(u=>u.role==='admin').map(u=>u.name)])];
  const crmAll=()=>MockAPI.getLeads()||[];
  const crmScore=l=>l.creditScore==null?'':`${l.creditScore}${l.creditScoreDate?` (as of ${new Date(l.creditScoreDate+'T12:00:00').toLocaleDateString('en-US',{month:'short',year:'numeric'})})`:''}`;
  const crmAge=dob=>{if(!dob)return null;const b=new Date(dob+'T12:00:00'),n=new Date();let a=n.getFullYear()-b.getFullYear();if(n.getMonth()<b.getMonth()||(n.getMonth()===b.getMonth()&&n.getDate()<b.getDate()))a--;return a;};
  const crmDob=dob=>dob?`${new Date(dob+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})} (age ${crmAge(dob)})`:'';
  const CRM_ST={'New':'#3a6ea5','Contacted':'#6b5bd2','Nurturing':'#c9a24e','Touring':'#d0782a','Under contract':'#1f7a52','Closed':'#0a1830','Past client':'#2f7d86','Lost':'#9aa1ad'};
  const crmOpenLead=l=>!l.archived&&!['Closed','Past client','Lost'].includes(l.status);
  /* In escrow: at the Under contract stage. It is shown beside Client (a past client can be in escrow again) and
     never changes who is a Client; that still comes from recorded closings. */
  const crmInEscrow=l=>!!l&&l.status==='Under contract'&&!l.archived;
  const crmClientBadge=l=>l.contactType==='Client'?`<span class="crm-reg crm-client" title="Client${l.clientSince?' since '+esc(new Date(l.clientSince+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})):''}">Client</span>`:''+(crmInEscrow(l)?'<span class="crm-reg crm-escrow" title="Under contract. Becomes a Client when the closing is recorded.">In escrow</span>':'');
  function crmFiltered(skipIns){const q=A.crmQ.toLowerCase();
    const ls=crmAll().filter(l=>(A.crmShow==='all'||(A.crmShow==='archived'?l.archived:!l.archived))&&(!q||[l.id,l.name,l.middleName,crmSpouse(l)?.name,l.email,l.phone,l.message,l.home,l.referredBy,(l.tags||[]).join(' ')].join(' ').toLowerCase().includes(q))&&(!A.crmKind||(A.crmKind==='Escrow'?crmInEscrow(l):A.crmKind==='Refi'?rfInRange(l):(l.contactType||'Lead')===A.crmKind))&&(!A.crmStage||l.status===A.crmStage)&&fMatch(A.crmType,l.type)&&(!A.crmTxn||(A.crmTxn==='none'?!l.transactionType:l.transactionType===A.crmTxn))&&fMatch(A.crmSrc,l.source)&&(!A.crmTag||(A.crmTag===BLANK?!(l.tags||[]).length:(l.tags||[]).includes(A.crmTag)))&&fMatch(A.crmHeat,l.heat)&&(!A.crmOwner||(A.crmOwner==='none'?!l.assignedTo:l.assignedTo===A.crmOwner))&&(!C.star||l.starred)&&(skipIns||!A.crmIns||crmInsightMatch(A.crmIns,l)));
    const by={activity:(a,b)=>String(b.lastActivity||'').localeCompare(String(a.lastActivity||'')),newest:(a,b)=>String(b.submittedAt).localeCompare(String(a.submittedAt)),score:(a,b)=>(b.score||0)-(a.score||0),name:(a,b)=>String(a.name||a.email).localeCompare(String(b.name||b.email)),follow:(a,b)=>(a.nextFollowUp||'9999').localeCompare(b.nextFollowUp||'9999')};
    return ls.sort(by[A.crmSort]||by.activity);}

  function crmNav(){const n=crmAll().filter(l=>!l.archived).length;
    return `<div class="crm-top"><div class="crm-nav" role="tablist" aria-label="CRM views">${[['dashboard','Dashboard'],['list',`Contacts <b>${n}</b>`],['pipeline','Pipeline'],...(crmDupGroups().length||C.view==='dups'?[['dups',`Possible duplicates <b class="${crmDupGroups().length?'warn':''}">${crmDupGroups().length}</b>`]]:[])].map(([v,l])=>`<button type="button" role="tab" aria-selected="${!C.lead&&C.view===v}" class="${!C.lead&&C.view===v?'on':''}" data-action="crm-view" data-view="${v}">${l}</button>`).join('')}</div>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="crm-add">+ Add contact</button><button type="button" class="adm-mini ghost" data-action="crm-import">Import</button><button type="button" class="adm-mini ghost" data-action="adm-export" data-coll="leads">Export CSV</button><button type="button" class="adm-link danger crm-wipe-btn" data-action="crm-wipe">Delete all contacts</button></div></div>
      ${C.wipe?crmWipePanel():''}${C.add?crmAddForm():''}${C.imports?crmImportPanel():''}`;}
  /* Delete all contacts: shows what will go, then needs DELETE typed to do it. */
  function crmWipePanel(){const w=C.wipe;if(w.loading)return `<section class="crm-panel crm-wipe"><p>Counting contacts…</p></section>`;
    if(w.error)return `<section class="crm-panel crm-wipe"><header><h3>Delete all contacts</h3><button type="button" class="adm-link" data-action="crm-wipe">Close</button></header><p class="auth-error">${esc(w.error)}</p></section>`;
    if(w.done)return `<section class="crm-panel crm-wipe done"><header><h3>Contacts deleted</h3><button type="button" class="adm-link" data-action="crm-wipe">Close</button></header><p><b>${w.done.deleted}</b> contact${w.done.deleted===1?'':'s'} deleted${w.done.kept?`; <b>${w.done.kept}</b> kept because ${w.done.kept===1?'it is':'they are'} linked to a closed home or closed loan`:''}. You can import your fresh list now with <b>Import</b>.</p></section>`;
    const c=w.counts;if(!c.deleting)return `<section class="crm-panel crm-wipe"><header><h3>Delete all contacts</h3><button type="button" class="adm-link" data-action="crm-wipe">Close</button></header><p>There are no contacts to delete${c.kept?` (${c.kept} ${c.kept===1?'is':'are'} linked to closed homes or loans and ${c.kept===1?'stays':'stay'})`:''}.</p></section>`;
    return `<section class="crm-panel crm-wipe"><header><h3>Delete all contacts?</h3><button type="button" class="adm-link" data-action="crm-wipe">Cancel</button></header>
      <ul><li><b>${c.deleting}</b> contact${c.deleting===1?'':'s'} and their <b>${c.notes}</b> note${c.notes===1?'':'s'} and activity entries will be <b>permanently deleted</b>. This cannot be undone.</li>
      ${c.kept?`<li><b>${c.kept}</b> contact${c.kept===1?'':'s'} linked to a closed home or closed loan ${c.kept===1?'stays':'stay'}, so those records keep their names.</li>`:''}
      ${c.tasks?`<li><b>${c.tasks}</b> task${c.tasks===1?'':'s'} linked to these contacts ${c.tasks===1?'stays':'stay'}, no longer linked to a contact.</li>`:''}
      <li>Website accounts, saved homes, closed homes, closed loans and payments are not changed.</li></ul>
      <p class="adm-muted">Tip: click <b>Export CSV</b> first to keep a copy.</p>
      <form id="crmWipeForm" class="crm-wipe-form" novalidate><label><span>Type <b>DELETE</b> to confirm</span><input name="confirm" autocomplete="off" spellcheck="false" placeholder="DELETE"></label><button class="studio-btn danger" type="submit">Delete ${c.deleting} contact${c.deleting===1?'':'s'}</button><p class="auth-error" role="alert" hidden></p></form></section>`;}

  /* Spouse = another lead. Its name, and a dropdown of the leads it can be. */
  const crmSpouse=l=>l&&l.spouseId?crmAll().find(x=>x.id===l.spouseId)||null:null;
  /* A household shares its closings: the contact screen lists the contact's own closed homes and loans and the
     spouse's, without copying them (each record keeps one contact, so counts and IDs stay right). */
  const crmHousehold=(rows,l)=>{const sp=crmSpouse(l);return (rows||[]).filter(c=>c.leadId===l.id||(sp&&c.leadId===sp.id));};
  const spTag=(c,l)=>c.leadId===l.id?'':(()=>{const sp=crmSpouse(l);return `<button type="button" class="crm-sp-tag" data-action="crm-open" data-id="${esc(c.leadId)}" title="Recorded on the spouse's contact, ${esc(sp?sp.name:c.leadId)}">Spouse · ${esc(sp?(sp.firstName||sp.name):c.leadId)}</button> `;})();
  /* Closed loans for a contact: their own, those they are a co-borrower on, and their spouse's (and the spouse's
     co-borrower loans). Each loan once. */
  const crmLoansFor=l=>{const sp=crmSpouse(l),ids=new Set([l.id,...(sp?[sp.id]:[])]);
    return MockAPI.getClosedLoans().filter(c=>ids.has(c.leadId)||(c.coBorrowers||[]).some(b=>ids.has(b.leadId)));};
  const loanTag=(c,l)=>{const cob=c.coBorrowers||[],me=cob.find(b=>b.leadId===l.id);
    const sp=crmSpouse(l);let tag='';
    if(me)tag=`<button type="button" class="crm-sp-tag cob" data-action="crm-open" data-id="${esc(c.leadId)}" title="Main borrower: ${esc([c.firstName,c.lastName].filter(Boolean).join(' ')||c.leadId)}. Open their contact.">Co-borrower · ${esc(me.relationship||'Other')}</button> `;
    else if(sp&&c.leadId===sp.id)tag=spTag(c,l);
    else if(c.leadId!==l.id){tag=`<button type="button" class="crm-sp-tag" data-action="crm-open" data-id="${esc(sp?sp.id:c.leadId)}" title="Spouse's co-borrower loan">Spouse · ${esc(sp?(sp.firstName||sp.name):'')}</button> `;}
    const others=[...(c.leadId!==l.id?[{leadId:c.leadId,name:[c.firstName,c.lastName].filter(Boolean).join(' ')||c.leadId,relationship:'main borrower'}]:[]),...cob.filter(b=>b.leadId!==l.id)];
    return tag+(others.length?`<span class="cl-cob-with">With ${others.map(b=>`<button type="button" class="crm-inline-link" data-action="crm-open" data-id="${esc(b.leadId)}">${esc(b.name)}</button> <span class="adm-muted">(${esc(b.relationship)})</span>`).join(', ')}</span><br>`:'');};
  /* Relationships panel: the spouse (set in Contact details) and every other linked contact, with how they are
     related. Pick a contact and a relationship to link; change the relationship in place; Remove unlinks. */
  function crmRelPanel(l){const all=crmAll(),by=id=>all.find(x=>x.id===id),sp=crmSpouse(l),links=((by(l.id)||l).links||[]).filter(k=>by(k.leadId));
    const rels=cur=>MockAPI.dd('contact.relationship',cur);
    const who=x=>`<button type="button" class="crm-inline-link" data-action="crm-open" data-id="${esc(x.id)}">${esc(crmLeadLabel(x))}</button>${x.contactType==='Client'?' <span class="crm-reg crm-client">Client</span>':''}`;
    const taken=new Set([l.id,...(sp?[sp.id]:[]),...links.map(k=>k.leadId)]);
    const pick=all.filter(x=>!taken.has(x.id)&&!x.archived).sort((a,b)=>crmLeadLabel(a).localeCompare(crmLeadLabel(b)));
    return `<section class="crm-panel crm-rel"><header><h3>Relationships</h3><span class="adm-muted">${links.length+(sp?1:0)}</span></header>
      <ul class="crm-rel-list">${sp?`<li><span class="crm-rel-who">${who(sp)}</span><span class="crm-rel-kind spouse" title="Set in Contact details → Spouse">Spouse</span></li>`:''}
      ${links.map(k=>{const x=by(k.leadId);return `<li><span class="crm-rel-who">${who(x)}</span><select data-rel-link="${esc(k.leadId)}" aria-label="How ${esc(crmLeadLabel(x))} is related">${rels(k.relationship).map(r=>`<option ${r===k.relationship?'selected':''}>${esc(r)}</option>`).join('')}</select><button type="button" class="adm-link danger" data-action="crm-rel-del" data-id="${esc(String(k.id))}" title="Unlink these two contacts">Remove</button></li>`;}).join('')}
      ${(()=>{const src=l.referredByRef&&refById().get(l.referredByRef),txt=String(l.referredBy||'').trim();if(!src&&!txt)return '';
        return `<li class="crm-rel-ref"><span class="crm-rel-who">${src?(src.type==='L'?`<button type="button" class="crm-inline-link" data-action="crm-open" data-id="${esc(src.id)}">${esc(src.name)}</button>`:`<button type="button" class="crm-inline-link" data-action="id-open" data-id="${esc(src.id)}">${esc(src.name)}</button> <span class="adm-muted">${esc(src.kind)}</span>`):`${esc(txt)} <span class="adm-muted">(not linked)</span>`}</span><span class="crm-rel-kind ref">Referred them</span></li>`;})()}
      ${(()=>{const g=refStats().get(l.id);if(!g||!g.leads.length)return '';return `<li class="crm-rel-ref"><span class="crm-rel-who">Referred ${g.leads.length} contact${g.leads.length===1?'':'s'}${g.clients?`, ${g.clients} became client${g.clients===1?'':'s'}`:''}: ${g.leads.map(x=>`<button type="button" class="crm-inline-link" data-action="crm-open" data-id="${esc(x.id)}">${esc(x.name||x.email)}</button>`).join(', ')}</span><button type="button" class="adm-link" data-action="ref-show" data-id="${esc(l.id)}">Referral Sources →</button></li>`;})()}
      ${!sp&&!links.length?'<li class="crm-empty">No linked contacts yet. Link a partner, parent, child, sibling, friend or business partner below. A spouse is set in Contact details.</li>':''}</ul>
      <form id="crmRelForm" class="crm-rel-add"><div class="crm-rel-pick"><select name="otherId" class="rel-lead" required aria-label="Contact to link"><option value="">Pick a contact</option>${pick.map(x=>`<option value="${esc(x.id)}">${esc(crmLeadLabel(x))}${x.email?' · '+esc(x.email):''} · ${esc(x.id)}</option>`).join('')}</select></div>
        <label>is their<select name="relationship" required>${rels('').map(r=>`<option>${esc(r)}</option>`).join('')}</select></label><button class="adm-mini">Link</button></form></section>`;}
  /* ======================= Showings: homes shown to buyers (Dec 22, 2026) =======================
     Each contact has a list of homes (SH-0001…) moving through stages. The contact screen shows the list; CRM → Showings
     shows every buyer's homes and plans tour days; "+ Buyer's list" on a property page adds a home. Buyers signed in with
     the contact's email see their homes under Saved homes and answer Love it / Watch / Not for me / Request a showing. */
  const SH_OPEN=['Suggested','Showing scheduled','Toured','Second showing','Watch list','Offer','Under contract'];
  const SH_SORT=['Under contract','Offer','Showing scheduled','Second showing','Toured','Watch list','Suggested','Closed','Offer lost','Rejected','Off market'];
  const SH_CLASS=s=>({'Suggested':'s-sug','Showing scheduled':'s-sched','Toured':'s-tour','Second showing':'s-sched','Watch list':'s-watch','Offer':'s-offer','Under contract':'s-uc','Closed':'s-closed','Rejected':'s-rej','Offer lost':'s-rej','Off market':'s-rej'}[s]||'');
  const SH_BUYER={Love:['♥','Loves it','b-love'],Watch:['👁','Watching','b-watch'],Pass:['✕','Not for them','b-pass'],Tour:['📅','Wants a showing','b-tour']};
  const shToday=()=>MockAPI.localDay(new Date().toISOString());
  const shWhen=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(String(v||''));if(!m)return '';const d=new Date(+m[1],m[2]-1,+m[3]);const day=d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});if(!m[4])return day;const h=+m[4];return `${day}, ${h%12||12}:${m[5]} ${h>=12?'PM':'AM'}`;};
  const shTime=v=>{const m=/T(\d{2}):(\d{2})/.exec(String(v||''));if(!m)return '';const h=+m[1];return `${h%12||12}:${m[2]} ${h>=12?'PM':'AM'}`;};
  const shMoney=n=>n?'$'+Number(n).toLocaleString('en-US'):'—';
  const shHomeLine=h=>[h.beds?h.beds+' bd':'',h.baths?h.baths+' ba':'',h.sqft?Number(h.sqft).toLocaleString('en-US')+' sqft':''].filter(Boolean).join(' · ');
  const shPrice=h=>{const now=h.curPrice||h.price;const d=h.price&&h.curPrice&&h.curPrice!==h.price?h.curPrice-h.price:0;return `${shMoney(now)}${d?` <small class="sh-chg ${d<0?'down':'up'}" title="Was ${shMoney(h.price)} when added">${d<0?'↓':'↑'} ${shMoney(Math.abs(d))}</small>`:''}`;};
  const shOpenBtn=h=>h.mls||h.listingKey?`<button type="button" class="adm-link sh-addr" data-action="pc-open" data-key="${esc(h.listingKey||'')}" data-mls="${esc(h.mls||'')}" title="Open the listing">${esc(h.address)}</button>`:`<b class="sh-addr">${esc(h.address)}</b>`;
  const shStars=h=>`<span class="sh-stars" role="group" aria-label="Your rating">${[1,2,3,4,5].map(n=>`<button type="button" data-action="sh-rate" data-id="${esc(h.id)}" data-n="${n}" class="${(h.rating||0)>=n?'on':''}" title="Rate ${n} of 5" aria-label="${n} star${n===1?'':'s'}">★</button>`).join('')}</span>`;
  const shBuyerBadge=h=>{const b=SH_BUYER[h.buyerReaction];if(!b)return '';return `<span class="sh-buyer ${b[2]} ${h.buyerNew?'is-new':''}" title="${esc((h.buyerReason?h.buyerReason+'. ':'')+(h.buyerComment||''))}">${b[0]} Buyer: ${esc(b[1])}${h.buyerReason?' — '+esc(h.buyerReason):''}</span>${h.buyerComment?`<small class="sh-buyer-c">“${esc(h.buyerComment)}”</small>`:''}`;};
  const shStageSel=h=>`<select class="sh-stage ${SH_CLASS(h.stage)}" data-sh-stage="${esc(h.id)}" aria-label="Stage for ${esc(h.address)}">${MockAPI.showingChoices().stages.map(s=>`<option ${s===h.stage?'selected':''}>${s}</option>`).join('')}</select>`;
  /* Address search on Add home (Dec 24, 2026): as you type, homes whose address has those words (listing cache first,
     then the live MLS, any status); pick one to fill the form. */
  const SHADDR={timer:0,seq:0,hits:[]};
  const shAddrClose=f=>{const l=f&&f.querySelector('.sh-addr-list');if(l){l.hidden=true;l.innerHTML='';}};
  async function shAddrSearch(inp,now){const f=inp.closest('form'),list=f&&f.querySelector('.sh-addr-list');if(!list)return;const q=String(inp.value||'').trim();clearTimeout(SHADDR.timer);
    if(q.replace(/\s/g,'').length<3){shAddrClose(f);return;}
    const run=async()=>{const my=++SHADDR.seq;list.hidden=false;list.innerHTML='<p class="sh-addr-msg">Searching…</p>';let homes=[];
      try{const data=await fetch('/api/listings?'+new URLSearchParams({address:q,top:'8'})).then(r=>r.json());homes=data&&data.live?DataPorts.homesFrom(data.properties,data.media,data.openHouses):[];}catch{}
      if(my!==SHADDR.seq)return;SHADDR.hits=homes.slice(0,8);
      list.innerHTML=SHADDR.hits.length?SHADDR.hits.map((h,i)=>`<button type="button" class="sh-addr-hit" role="option" data-action="sh-addr-pick" data-i="${i}"><b>${esc(h.address||'')}</b><span>${esc([h.city,h.price?usd(h.price):'',h.beds!=null?h.beds+' bd':'',h.status||'',(h.mlsNumber||h.mls)?'MLS #'+(h.mlsNumber||h.mls):''].filter(Boolean).join(' · '))}</span></button>`).join('')
        :`<p class="sh-addr-msg">No home with that address in the MLS feed. Keep typing it, and fill in the details yourself.</p>`;};
    if(now)run();else SHADDR.timer=setTimeout(run,350);}
  document.addEventListener('input',e=>{const el=e.target;if(el&&el.matches&&el.matches('input[data-sh-addr]'))shAddrSearch(el);},true);
  document.addEventListener('keydown',e=>{const el=e.target;if(el&&el.matches&&el.matches('input[data-sh-addr]')){if(e.key==='Escape')shAddrClose(el.closest('form'));if(e.key==='Enter'){const first=el.closest('form').querySelector('.sh-addr-hit');if(first&&!el.closest('form').querySelector('.sh-addr-list').hidden){e.preventDefault();first.click();}}}},true);
  document.addEventListener('click',e=>{const open=document.querySelector('.sh-addr-list:not([hidden])');if(open&&!e.target.closest('.sh-addr-wrap'))shAddrClose(open.closest('form'));},true);
  function shForm(h,leadId){const c=MockAPI.showingChoices(),v=k=>esc(h?(h[k]??''):'');const isNew=!h;
    return `<form class="sh-form" id="shForm" data-id="${esc(h?h.id:'')}" data-lead="${esc(leadId||'')}" novalidate>
      ${isNew?`<div class="sh-find"><label>MLS #<input name="mls" inputmode="numeric" maxlength="20" placeholder="e.g. 2712345" autocomplete="off"></label><button type="button" class="adm-mini" data-action="sh-lookup">Look up</button><small class="adm-muted">Type an MLS # or start typing the address below and pick the home: the address, price and details fill in from the MLS. Or type them yourself.</small></div>`:''}
      <div class="crm-grid sh-grid">
        <label class="wide sh-addr-wrap">Address<input name="address" maxlength="200" value="${v('address')}" required ${isNew?'data-sh-addr autocomplete="off" placeholder="Start typing, e.g. 494 Grass Range" aria-autocomplete="list" aria-controls="shAddrList"':''}>${isNew?'<div class="sh-addr-list" id="shAddrList" role="listbox" hidden></div>':''}</label>
        <label>City<input name="city" maxlength="80" value="${v('city')}"></label>
        <label>List price<input name="price" inputmode="numeric" value="${v('curPrice')||v('price')}"></label>
        <label>Beds<input name="beds" type="number" min="0" step="1" value="${v('beds')}"></label><label>Baths<input name="baths" type="number" min="0" step=".5" value="${v('baths')}"></label><label>Sq ft<input name="sqft" type="number" min="0" value="${v('sqft')}"></label>
        <label>Stage<select name="stage">${c.stages.map(s=>`<option ${s===(h?h.stage:'Suggested')?'selected':''}>${s}</option>`).join('')}</select></label>
        <label>Showing date &amp; time<input name="showingAt" type="datetime-local" value="${v('showingAt')}"></label>
        <label>Reason rejected<select name="rejectReason"><option value="">—</option>${((x=>x&&x.length?x:['Price','Location','Layout','Condition','Size','HOA','Schools','Lot / yard','Noise / traffic','Sold to someone else','Other'])(MockAPI.dd('showing.reject',h?h.rejectReason:''))).map(r=>`<option ${h&&r===h.rejectReason?'selected':''}>${esc(r)}</option>`).join('')}</select></label>
        <label>Offer amount<input name="offerAmount" inputmode="numeric" value="${v('offerAmount')}" placeholder="$"></label>
        <label>Offer date<input name="offerDate" type="date" value="${v('offerDate')}"></label>
        <label>Offer status<select name="offerStatus"><option value="">—</option>${c.offers.map(s=>`<option ${h&&s===h.offerStatus?'selected':''}>${s}</option>`).join('')}</select></label>
        <label class="wide">Your notes <small class="adm-muted">(only you see these)</small><textarea name="notes" rows="2" maxlength="4000">${v('notes')}</textarea></label>
        <label class="sh-share"><input type="checkbox" name="shared" ${!h||h.shared?'checked':''}> Show this home to the buyer when they sign in</label>
        <input type="hidden" name="listingKey" value="${v('listingKey')}"><input type="hidden" name="photo" value="${v('photo')}"><input type="hidden" name="assumable" value="${h&&h.assumable?'1':''}"><input type="hidden" name="listingStatus" value="${v('listingStatus')}">
      </div><p class="crm-form-err" hidden></p>
      <div class="crm-form-foot"><button class="studio-btn" type="submit">${isNew?'Add home':'Save'}</button><button type="button" class="adm-link" data-action="sh-cancel">Cancel</button>${h?`<button type="button" class="adm-link danger" data-action="sh-del" data-id="${esc(h.id)}">Remove from list</button>`:''}</div></form>`;}
  function shCard(h,buyer){const editing=A.shEdit===h.id;
    const quick=[['Toured','Toured'],['Watch list','Watch'],['Second showing','2nd showing'],['Offer','Offer'],['Rejected','Reject']].filter(([s])=>s!==h.stage&&!['Closed','Under contract'].includes(h.stage));
    return `<li class="sh-card ${SH_CLASS(h.stage)} ${h.buyerNew?'has-new':''}" data-sh="${esc(h.id)}">
      <div class="sh-photo">${h.photo?`<img src="${esc(h.photo)}" alt="" loading="lazy">`:'<span>🏠</span>'}</div>
      <div class="sh-main">${buyer?`<button type="button" class="adm-link sh-buyer-name" data-action="crm-open-task-lead" data-id="${esc(h.leadId)}">👤 ${esc(buyer)}</button>`:''}<div class="sh-top">${shOpenBtn(h)} <small class="adm-muted">${esc(h.city||'')}${h.mls?' · MLS '+esc(h.mls):''} · <button type="button" class="adm-link rec-id" data-action="sh-open" data-id="${esc(h.id)}">${esc(h.id)}</button></small></div>
        <div class="sh-facts"><b>${shPrice(h)}</b>${shHomeLine(h)?' · '+esc(shHomeLine(h)):''}${h.assumable?' · <span class="sh-tag">Assumable</span>':''}${h.listingStatus&&h.listingStatus!=='Active'?` · <span class="sh-tag warn">${esc(h.listingStatus)}</span>`:''}${!h.shared?' · <span class="sh-tag">Hidden from buyer</span>':''}</div>
        <div class="sh-status">${shStageSel(h)}${h.showingAt?`<span class="sh-when ${h.showingAt.slice(0,10)<shToday()&&h.stage==='Showing scheduled'?'late':''}">📅 ${esc(shWhen(h.showingAt))}</span>`:''}${h.stage==='Rejected'&&h.rejectReason?`<span class="sh-why">${esc(h.rejectReason)}</span>`:''}${h.offerAmount||h.offerStatus?`<span class="sh-offer">Offer ${shMoney(h.offerAmount)}${h.offerStatus?' · '+esc(h.offerStatus):''}</span>`:''}${shStars(h)}</div>
        ${h.buyerReaction||h.buyerComment?`<div class="sh-fb">${shBuyerBadge(h)}</div>`:''}
        ${h.notes&&!editing?`<p class="sh-notes">${esc(h.notes)}</p>`:''}
        <div class="sh-acts">${quick.map(([s,l])=>`<button type="button" class="adm-link" data-action="sh-quick" data-id="${esc(h.id)}" data-stage="${esc(s)}">${l}</button>`).join('')}<button type="button" class="adm-link" data-action="sh-edit" data-id="${editing?'':esc(h.id)}">${editing?'Close':'Edit'}</button></div>
        ${editing?shForm(h,h.leadId):''}</div></li>`;}
  function crmHomesPanel(l){const all=MockAPI.getShowings(l.id),f=A.shShow||'active';
    const open=all.filter(h=>SH_OPEN.includes(h.stage)),done=all.filter(h=>!SH_OPEN.includes(h.stage));
    const ls=(f==='all'?all:f==='done'?done:f==='watch'?all.filter(h=>h.stage==='Watch list'):open).slice().sort((a,b)=>(SH_SORT.indexOf(a.stage)+1||99)-(SH_SORT.indexOf(b.stage)+1||99)||String(a.showingAt||'9').localeCompare(String(b.showingAt||'9'))||String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const cnt=s=>all.filter(h=>h.stage===s).length,fresh=all.filter(h=>h.buyerNew).length;
    const sum=[['Showing scheduled','scheduled'],['Toured','toured'],['Watch list','watching'],['Offer','offer'],['Under contract','under contract'],['Rejected','rejected']].map(([s,w])=>cnt(s)?`${cnt(s)} ${w}`:'').filter(Boolean).join(' · ');
    const user=(MockAPI.getUsers?.()||[]).find(u=>l.email&&String(u.email||'').toLowerCase()===String(l.email).toLowerCase());
    if(fresh)setTimeout(()=>{MockAPI.showingsSeen(l.id);},4000);
    return `<section class="crm-panel sh-panel" id="shPanel"><header><h3>Homes &amp; showings</h3><span class="adm-muted">${all.length}${sum?' · '+sum:''}</span>${fresh?`<span class="sh-new">${fresh} new from the buyer</span>`:''}
        <div class="sh-head-acts">${all.some(h=>h.stage==='Showing scheduled')?`<button type="button" class="adm-mini ghost" data-action="sh-tour" data-lead="${esc(l.id)}">Plan tour day</button>`:''}<button type="button" class="adm-btn" data-action="sh-add" data-lead="${esc(l.id)}">+ Add home</button></div></header>
      ${A.shEdit==='new:'+l.id?shForm(null,l.id):''}
      ${all.length?`<div class="sh-filter" role="group" aria-label="Show">${[['active','In play',open.length],['watch','Watch list',cnt('Watch list')],['done','Rejected / done',done.length],['all','All',all.length]].map(([k,t,n])=>`<button type="button" data-action="sh-show" data-v="${k}" class="${f===k?'on':''}">${t} <b>${n}</b></button>`).join('')}</div>
        ${ls.length?`<ul class="sh-list">${ls.map(shCard).join('')}</ul>`:'<p class="crm-empty">Nothing here.</p>'}`:`<p class="crm-empty">No homes yet. Add the homes you show ${esc(l.firstName||'this buyer')} (by MLS #, or from any listing with <b>+ Buyer's list</b>), then track each one: scheduled, toured, watch list, rejected, offer.</p>`}
      <p class="adm-muted sh-foot">${l.email?(user?`${esc(l.firstName||'The buyer')} has a site account (${esc(l.email)}) and sees the shared homes under <b>Saved homes</b>, where they can answer Love it, Watch, Not for me or Request a showing.`:`When ${esc(l.firstName||'the buyer')} creates a site account with ${esc(l.email)}, they'll see the shared homes and can answer each one.`):'Add an email to this contact so they can see and answer their homes on the site.'}</p></section>`;}
  /* CRM → Showings: every buyer's homes, tour days with a route, and the pipeline numbers. */
  function admShowings(){const all=MockAPI.getShowings(),F=A.sh||(A.sh={when:'upcoming'}),q=String(F.q||'').toLowerCase().trim(),today=shToday();
    const leads=new Map(crmAll().map(l=>[l.id,l]));const nm=id=>{const l=leads.get(id);return l?crmLeadLabel(l):id;};
    const wk=new Date();wk.setDate(wk.getDate()+(7-wk.getDay())%7);const weekEnd=MockAPI.localDay(wk.toISOString());
    const thirty=MockAPI.localDay(new Date(Date.now()-30*864e5).toISOString());
    const upcoming=all.filter(h=>h.stage==='Showing scheduled'&&h.showingAt&&h.showingAt.slice(0,10)>=today);
    const whenOk=h=>{const d=String(h.showingAt||'').slice(0,10);return F.when==='upcoming'?(h.stage==='Showing scheduled'&&d>=today):F.when==='today'?d===today:F.when==='week'?(d>=today&&d<=weekEnd):F.when==='past'?(d&&d<today):true;};
    const ls=all.filter(h=>(!F.stage||h.stage===F.stage)&&(!F.lead||h.leadId===F.lead)&&(F.stage||F.lead||q?true:whenOk(h))&&(!q||[h.id,h.address,h.city,h.mls,nm(h.leadId),h.notes,h.buyerComment].join(' ').toLowerCase().includes(q)))
      .sort((a,b)=>String(a.showingAt||'9999').localeCompare(String(b.showingAt||'9999'))||String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const kpi=(label,n,act,sub)=>`<button type="button" class="${act===F._k?'on':''}" data-action="sh-kpi" data-k="${act}"><b>${n}</b>${label}${sub?`<small>${sub}</small>`:''}</button>`;
    const days=new Map();for(const h of upcoming.slice().sort((a,b)=>a.showingAt.localeCompare(b.showingAt))){if(F.lead&&h.leadId!==F.lead)continue;const k=h.showingAt.slice(0,10)+'|'+h.leadId;if(!days.has(k))days.set(k,[]);days.get(k).push(h);}
    const route=stops=>{const a=stops.map(h=>[h.address,h.city,'NV'].filter(Boolean).join(', '));if(a.length===1)return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(a[0]);return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(a[a.length-1])+'&waypoints='+encodeURIComponent(a.slice(0,-1).join('|'))+'&travelmode=driving';};
    const tour=[...days.entries()].slice(0,12).map(([k,stops])=>{const [d,lid]=k.split('|');return `<div class="sh-day"><header><b>${esc(shWhen(d))}</b> · <button type="button" class="adm-link" data-action="crm-open-task-lead" data-id="${esc(lid)}">${esc(nm(lid))}</button> <span class="adm-muted">${stops.length} stop${stops.length===1?'':'s'}</span>
        <span class="sh-day-acts"><a class="adm-link" href="${esc(route(stops))}" target="_blank" rel="noopener">Route in Google Maps ↗</a><button type="button" class="adm-link" data-action="sh-copy" data-k="${esc(k)}">Copy itinerary</button></span></header>
        <ol>${stops.map(h=>`<li><span class="sh-t">${esc(shTime(h.showingAt)||'—')}</span> ${shOpenBtn(h)} <span class="adm-muted">${esc(h.city||'')} · ${shPrice(h)}${shHomeLine(h)?' · '+esc(shHomeLine(h)):''}</span>${shBuyerBadge(h)}
          <span class="sh-stop-acts"><button type="button" class="adm-mini ghost" data-action="sh-quick" data-id="${esc(h.id)}" data-stage="Toured">✓ Toured</button><button type="button" class="adm-mini ghost" data-action="sh-quick" data-id="${esc(h.id)}" data-stage="Watch list">👁 Watch</button><button type="button" class="adm-mini ghost" data-action="sh-quick" data-id="${esc(h.id)}" data-stage="Rejected">✕ Reject</button>${[h.address,h.city].filter(Boolean).length?`<a class="adm-mini ghost" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([h.address,h.city,'NV'].filter(Boolean).join(', '))}" target="_blank" rel="noopener">Directions</a>`:''}</span></li>`).join('')}</ol></div>`;}).join('');
    const stages=MockAPI.showingChoices().stages,buyers=[...new Set(all.map(h=>h.leadId))].map(id=>[id,nm(id)]).sort((a,b)=>a[1].localeCompare(b[1]));
    return `<div class="crm-top"><form class="adm-filters crm-filters ${A.shFilters?'tm-fopen':''}" id="admShFilters" onsubmit="return false"><label class="adm-search"><input name="q" value="${esc(F.q||'')}" placeholder="Search address, MLS #, buyer, notes…" aria-label="Search showings"></label><button type="button" class="tm-ftoggle" data-action="tm-sfilters" aria-expanded="${!!A.shFilters}">${A.shFilters?'Hide filters':'Filters'}</button>
        <select name="when" aria-label="When">${[['upcoming','Upcoming'],['today','Today'],['week','This week'],['past','Past'],['any','Any time']].map(([v,t])=>`<option value="${v}" ${F.when===v?'selected':''}>${t}</option>`).join('')}</select>
        <select name="stage" aria-label="Stage"><option value="">Any stage</option>${stages.map(s=>`<option ${F.stage===s?'selected':''}>${s}</option>`).join('')}</select>
        <select name="lead" aria-label="Buyer"><option value="">Any buyer</option>${buyers.map(([id,n])=>`<option value="${esc(id)}" ${F.lead===id?'selected':''}>${esc(n)}</option>`).join('')}</select></form>
      <div class="crm-top-actions"><button type="button" class="adm-mini ghost" data-action="sh-export">Export CSV</button></div></div>
      <div class="adm-pipeline sh-kpis">${kpi('Upcoming showings',upcoming.length,'upcoming')}${kpi('This week',upcoming.filter(h=>h.showingAt.slice(0,10)<=weekEnd).length,'week')}${/* QA issue CHR-23 (Dec 28, 2026): only homes marked Toured (or further: second showing, offer, contract, closed) whose showing date was in the last 30 days. Watch list and Rejected homes may never have been toured. */''}${kpi('Toured, last 30 days',all.filter(h=>['Toured','Second showing','Offer','Under contract','Closed'].includes(h.stage)&&h.showingAt&&String(h.showingAt).slice(0,10)>=thirty&&String(h.showingAt).slice(0,10)<=today).length,'toured')}${kpi('Watch list',all.filter(h=>h.stage==='Watch list').length,'Watch list')}${kpi('Offers out',all.filter(h=>h.stage==='Offer').length,'Offer')}${kpi('Under contract',all.filter(h=>h.stage==='Under contract').length,'Under contract')}${kpi('New buyer feedback',all.filter(h=>h.buyerNew).length,'fresh')}${kpi('Buyers asking for a showing',all.filter(h=>h.buyerReaction==='Tour'&&h.stage!=='Showing scheduled').length,'tourreq')}</div>
      ${tour?`<section class="crm-panel sh-tours"><header><h3>Tour days</h3><span class="adm-muted">upcoming showings by day and buyer, in time order</span></header>${tour}</section>`:''}
      ${ls.length&&isPhone()?`<ul class="sh-list sh-phone">${ls.map(h=>shCard(h,nm(h.leadId))).join('')}</ul>`:ls.length?`<div class="adm-table-wrap"><table class="adm-table sh-table"><thead><tr><th>ID</th><th>Buyer</th><th>Home</th><th>Price</th><th>Stage</th><th>Showing</th><th>Buyer says</th><th>Your rating</th><th>Updated</th></tr></thead><tbody>
        ${ls.map(h=>`<tr class="${h.buyerNew?'sh-row-new':''}"><td data-sort="${esc(h.id)}"><button type="button" class="adm-link rec-id" data-action="sh-open" data-id="${esc(h.id)}">${esc(h.id)}</button></td><td data-sort="${esc(nm(h.leadId).toLowerCase())}"><button type="button" class="adm-link" data-action="crm-open-task-lead" data-id="${esc(h.leadId)}">${esc(nm(h.leadId))}</button></td>
          <td data-sort="${esc(h.address.toLowerCase())}">${shOpenBtn(h)}<small class="adm-muted"> ${esc(h.city||'')}${h.mls?' · MLS '+esc(h.mls):''}</small></td><td data-sort="${h.curPrice||h.price||0}">${shPrice(h)}</td>
          <td data-sort="${esc(h.stage)}">${shStageSel(h)}${h.stage==='Rejected'&&h.rejectReason?`<small class="sh-why">${esc(h.rejectReason)}</small>`:''}</td><td data-sort="${esc(h.showingAt||'')}">${h.showingAt?esc(shWhen(h.showingAt)):'<span class="adm-muted">—</span>'}</td>
          <td>${shBuyerBadge(h)||'<span class="adm-muted">—</span>'}</td><td data-sort="${h.rating||0}">${shStars(h)}</td><td data-sort="${esc(h.updatedAt)}">${esc(fmtDate(String(h.updatedAt).slice(0,10)))}</td></tr>`).join('')}</tbody></table></div>`
        :`<p class="crm-empty">${all.length?'No homes match these filters. Try <b>Any time</b>.':'No homes on any buyer’s list yet. Open a contact and use <b>Homes &amp; showings → + Add home</b>, or <b>+ Buyer’s list</b> on any listing.'}</p>`}`;}
  async function shSave(id,patch){const res=await MockAPI.saveShowing({id,...patch});if(res&&res.ok===false){feedback(res.error||'Not saved.');return false;}return res;}
  async function shDo(action,t){const id=t.dataset.id;
    if(action==='tm-filters'){A.tmFilters=!A.tmFilters;paintAdm();return true;}
    if(action==='tm-cfilters'){A.cmFilters=!A.cmFilters;paint();return true;}
    if(action==='tm-cmore'){A.cmMore=true;paint();return true;}
    if(action==='tm-sfilters'){A.shFilters=!A.shFilters;paint();return true;}
    if(action==='tm-note'){const f=document.querySelector('#crmNoteForm');if(f){f.scrollIntoView({block:'center',behavior:'smooth'});setTimeout(()=>f.querySelector('textarea')?.focus(),350);}return true;}
    if(action==='tm-done'){const task=MockAPI.getTasks().find(x=>x.id===id);if(!task)return true;const st=task.status==='Done'?'Not started':'Done';t.disabled=true;
      const res=await MockAPI.patchTask(task,{status:st});paintAdm();feedback(res&&res.ok===false?res.error:res&&res.next?`Done. Next one added: ${res.next.task}, due ${fmtDay(res.next.dueDate)}.`:st==='Done'?'Marked done.':'Marked not done.');return true;}
    if(action==='sh-add'){A.shEdit='new:'+t.dataset.lead;paint();setTimeout(()=>$('#shForm [name=mls]')?.focus(),0);return true;}
    if(action==='sh-edit'){A.shEdit=id||null;paint();return true;}
    if(action==='sh-cancel'){A.shEdit=null;paint();return true;}
    if(action==='sh-show'){A.shShow=t.dataset.v;paint();return true;}
    if(action==='sh-open'){const h=MockAPI.getShowings().find(x=>x.id===id);if(!h)return true;Object.assign(A,{shEdit:id,shShow:SH_OPEN.includes(h.stage)?'active':'all'});
      const b=document.createElement('button');b.dataset.action='crm-open-task-lead';b.dataset.id=h.leadId;b.hidden=true;document.querySelector('.adm-side')?.appendChild(b);b.click();b.remove();
      setTimeout(()=>document.querySelector(`[data-sh="${CSS.escape(id)}"]`)?.scrollIntoView({block:'center',behavior:'smooth'}),400);return true;}
    if(action==='sh-rate'){const h=MockAPI.getShowings().find(x=>x.id===id);const n=Number(t.dataset.n);if(await shSave(id,{rating:h&&h.rating===n?'':n}))paint();return true;}
    if(action==='sh-quick'){const s=t.dataset.stage;if((s==='Rejected'||s==='Offer')&&A.tab==='showings'&&!isPhone()){shDo('sh-open',{dataset:{id}});setTimeout(()=>{const f=$('#shForm');if(f){f.elements.stage.value=s;(s==='Rejected'?f.elements.rejectReason:f.elements.offerAmount).focus();}},700);return true;}
      if((s==='Rejected'||s==='Offer')&&A.tab==='showings'){A.sh={...(A.sh||{}),when:'any',_k:''};}
      if(s==='Rejected'||s==='Offer'){A.shEdit=id;paint();setTimeout(()=>document.querySelector(`[data-sh="${CSS.escape(id)}"]`)?.scrollIntoView({block:'start',behavior:'smooth'}),50);setTimeout(()=>{const f=$('#shForm');if(!f)return;f.elements.stage.value=s;(s==='Rejected'?f.elements.rejectReason:f.elements.offerAmount).focus();},0);return true;}
      if(await shSave(id,{stage:s})){feedback(`Moved to ${s}.`);paint();}return true;}
    if(action==='sh-del'){if(!confirm('Remove this home from the buyer’s list? Its notes and feedback are deleted too.'))return true;const res=await MockAPI.deleteShowing(id);A.shEdit=null;feedback(res&&res.ok===false?res.error:'Removed.');paint();return true;}
    if(action==='sh-addr-pick'){const f=t.closest('form'),h=SHADDR.hits[Number(t.dataset.i)];if(!h)return true;shFill(f,h);if(f.elements.mls)f.elements.mls.value=h.mlsNumber||h.mls||h.listingId||f.elements.mls.value;shAddrClose(f);feedback('Filled in from the MLS.');return true;}
    if(action==='sh-lookup'){const f=t.closest('form'),mls=String(f.elements.mls.value||'').trim();if(!mls&&String(f.elements.address.value||'').trim().length>=3){shAddrSearch(f.elements.address,true);return true;}if(!mls){f.elements.mls.focus();return true;}t.disabled=true;let h=null;try{h=await resolveListing('',mls);}finally{t.disabled=false;}
      if(!h){feedback(`MLS #${mls} wasn't found in the feed. Type the address and details instead.`);f.elements.address.focus();return true;}shFill(f,h);feedback('Filled in from the MLS.');return true;}
    if(action==='sh-tour'){Object.assign(A,{tab:'showings',sh:{when:'upcoming',lead:t.dataset.lead}});paint();admTop&&admTop();return true;}
    if(action==='sh-kpi'){const k=t.dataset.k,F={};if(['upcoming','week'].includes(k))F.when=k;else if(k==='toured'){F.when='past';}else if(k==='fresh'||k==='tourreq'){F.when='any';F.q='';}else{F.when='any';F.stage=k;}F._k=k;A.sh=F;paint();
      if(k==='fresh'||k==='tourreq')setTimeout(()=>{document.querySelectorAll('.sh-table tbody tr').forEach(tr=>{const has=k==='fresh'?tr.classList.contains('sh-row-new'):!!tr.querySelector('.b-tour');tr.hidden=!has;});},0);return true;}
    if(action==='sh-copy'){const [d,lid]=t.dataset.k.split('|');const stops=MockAPI.getShowings(lid).filter(h=>h.stage==='Showing scheduled'&&String(h.showingAt).startsWith(d)).sort((a,b)=>a.showingAt.localeCompare(b.showingAt));
      const txt=`Home tour — ${shWhen(d)}\n`+stops.map((h,i)=>`${i+1}. ${shTime(h.showingAt)} — ${h.address}${h.city?', '+h.city:''} · ${shMoney(h.curPrice||h.price)}${shHomeLine(h)?' · '+shHomeLine(h):''}`).join('\n')+`\n\nJanardhan Vangala · (702) 215-1838`;
      try{await navigator.clipboard.writeText(txt);feedback('Itinerary copied. Paste it into a text or email to the buyer.');}catch{prompt('Copy the itinerary:',txt);}return true;}
    if(action==='sh-export'){const leads=new Map(crmAll().map(l=>[l.id,l]));const rows=MockAPI.getShowings().map(h=>({ID:h.id,Buyer:leads.get(h.leadId)?crmLeadLabel(leads.get(h.leadId)):h.leadId,'Contact ID':h.leadId,Address:h.address,City:h.city,'MLS #':h.mls,'Price when added':h.price,'Current price':h.curPrice,Beds:h.beds,Baths:h.baths,'Sq ft':h.sqft,Stage:h.stage,Showing:h.showingAt,'Your rating':h.rating||'','Reason rejected':h.rejectReason,'Offer amount':h.offerAmount||'','Offer date':h.offerDate,'Offer status':h.offerStatus,'Buyer says':h.buyerReaction,'Buyer reason':h.buyerReason,'Buyer comment':h.buyerComment,Notes:h.notes,'Shown to buyer':h.shared?'Yes':'No',Updated:h.updatedAt}));download('sos-showings.csv',toCSV(rows),'text/csv');feedback(`Exported ${rows.length}.`);return true;}
    return false;}
  const shFill=(f,h)=>{const set=(k,v)=>{if(f.elements[k]&&v!=null&&v!=='')f.elements[k].value=v;};set('address',h.address||h.name);set('city',h.city);set('price',h.price);set('beds',h.beds);set('baths',h.baths);set('sqft',h.sqft);set('listingKey',h.listingKey);set('photo',h.image||(h.photos||[])[0]);set('listingStatus',h.status);if(f.elements.assumable)f.elements.assumable.value=h.assumable?'1':'';if(f.elements.mls&&h.reference)f.elements.mls.value=h.reference;};
  const shFromHome=h=>({address:h.address||h.name,city:h.city||'',mls:String(h.reference||''),listingKey:h.listingKey||'',price:h.price||'',beds:h.beds||'',baths:h.baths||'',sqft:h.sqft||'',photo:h.image||(h.photos||[])[0]||'',assumable:h.assumable?'1':'',listingStatus:h.status||''});
  async function shSubmit(f){const err=$('.crm-form-err',f);err.hidden=true;const d=Object.fromEntries(new FormData(f));d.shared=f.elements.shared.checked?'Yes':'No';
    if(f.dataset.id)d.id=f.dataset.id;else d.leadId=f.dataset.lead;
    if(!String(d.address||'').trim()){err.hidden=false;err.textContent='Enter the address, or an MLS # and Look up.';f.elements.address.focus();return;}
    if(d.stage==='Rejected'&&!d.rejectReason){err.hidden=false;err.textContent='Pick the reason the buyer rejected it.';f.elements.rejectReason.focus();return;}
    if(d.stage==='Showing scheduled'&&!d.showingAt){err.hidden=false;err.textContent='Enter the showing date and time.';f.elements.showingAt.focus();return;}
    const btn=$('button[type=submit]',f);btn.disabled=true;const res=await MockAPI.saveShowing(d);btn.disabled=false;
    if(res&&res.ok===false){err.hidden=false;err.textContent=res.error||'Not saved.';return;}A.shEdit=null;feedback(d.id?'Saved.':`Added as ${res.id}.`);paint();}
  /* "+ Buyer's list" on a property page: pick the contact, then add the home with one click. */
  function shPickOpen(h){document.getElementById('shPick')?.remove();const ls=crmAll().filter(l=>!l.archived).sort((a,b)=>(a.status==='Touring'?0:1)-(b.status==='Touring'?0:1)||crmLeadLabel(a).localeCompare(crmLeadLabel(b)));
    const box=document.createElement('div');box.id='shPick';box.className='sh-pick';box.setAttribute('role','dialog');box.setAttribute('aria-label',"Add to a buyer's list");
    box.innerHTML=`<form id="shPickForm" class="studio-overlay"><header><b>Add to a buyer’s list</b><button type="button" class="adm-link" data-sh-pick-close>Close ✕</button></header>
      <p class="adm-muted">${esc(h.address||h.name)} · ${shMoney(h.price)}</p>
      <label>Buyer<select name="leadId" class="rel-lead" data-ls-ph="Search contacts (Touring first)…" data-ls-noun="contact" required><option value="">Pick a contact</option>${ls.map(l=>`<option value="${esc(l.id)}">${esc(crmLeadLabel(l))}${l.status==='Touring'?' · Touring':''} · ${esc(l.id)}</option>`).join('')}</select></label>
      <label>Stage<select name="stage">${['Suggested','Showing scheduled','Toured','Watch list'].map(s=>`<option>${s}</option>`).join('')}</select></label>
      <label>Showing date &amp; time<input name="showingAt" type="datetime-local"></label>
      <p class="crm-form-err" hidden></p><button class="studio-btn" type="submit">Add home</button></form>`;
    document.body.appendChild(box);leadSearch(box.querySelector('select[name=leadId]'));box.querySelector('.lead-search')?.focus();
    box.addEventListener('click',e=>{if(e.target.closest('[data-sh-pick-close]')||e.target===box)box.remove();});
    box.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const f=e.target,err=$('.crm-form-err',f);err.hidden=true;const d=Object.fromEntries(new FormData(f));
      if(!d.leadId){err.hidden=false;err.textContent='Pick the buyer.';return;}if(d.stage==='Showing scheduled'&&!d.showingAt){err.hidden=false;err.textContent='Enter the showing date and time.';return;}
      const res=await MockAPI.saveShowing({...shFromHome(h),leadId:d.leadId,stage:d.stage,showingAt:d.showingAt});if(res&&res.ok===false){err.hidden=false;err.textContent=res.error||'Not added.';return;}
      box.remove();feedback(`Added to ${crmLeadLabel(crmAll().find(l=>l.id===d.leadId)||{})}’s homes as ${res.id}.`);});}
  /* Inline stage change from a card or the Showings table. */
  document.addEventListener('change',async e=>{const s=e.target.closest&&e.target.closest('select[data-sh-stage]');if(!s)return;const id=s.dataset.shStage,v=s.value;
    if(v==='Rejected'||v==='Showing scheduled'&&!(MockAPI.getShowings().find(x=>x.id===id)||{}).showingAt||v==='Offer'){A.shEdit=id;if(A.tab==='showings'&&!isPhone()){const h=MockAPI.getShowings().find(x=>x.id===id);if(h){shDo('sh-open',{dataset:{id}});}}else paint();setTimeout(()=>{const f=$('#shForm');if(f){f.elements.stage.value=v;(v==='Rejected'?f.elements.rejectReason:v==='Offer'?f.elements.offerAmount:f.elements.showingAt).focus();}},450);return;}
    if(await shSave(id,{stage:v})){feedback(`Moved to ${v}.`);paint();}});
  function shInput(e){const el=e.target,ff=el.closest&&el.closest('#admShFilters');if(!ff||!el.name)return false;A.sh=A.sh||{};A.sh[el.name]=el.value;A.sh._k='';paint();setTimeout(()=>{const x=$('#admShFilters [name='+el.name+']');if(x&&el.name==='q'){x.focus();x.setSelectionRange(x.value.length,x.value.length);}},0);return true;}

  /* ======================= Referral sources (Dec 21, 2026) =======================
     "Referred by" links to the source's record: a contact (L-), a Realtor partner (RP-), a CPA (CPA-), an attorney
     (ATT-) or another referral source (RS-, Vendors → Other Referral Sources) for friends and anyone else. A name
     typed with no record is kept as text (and links itself when it exactly matches one record). */
  const REF_KINDS={L:'Contact',RP:'Realtor',CPA:'CPA',ATT:'Attorney',RS:'Other'};
  function refAll(){const out=[];
    for(const l of crmAll())if(!l.archived)out.push({id:l.id,kind:l.contactType==='Client'?'Client':'Contact',name:crmLeadLabel(l),sub:l.email||l.phone||'',last:(l.lastContactedAt||'').slice(0,10),phone:l.phone||'',email:l.email||'',type:'L'});
    for(const p of (MockAPI.getPartners&&MockAPI.getPartners())||[])out.push({id:p.id,kind:'Realtor',name:p.name,sub:p.state||'',last:p.lastContacted||'',type:'RP',active:p.active});
    for(const v of (MockAPI.getVendors&&MockAPI.getVendors())||[])out.push({id:v.id,kind:v.kind==='cpa'?'CPA':v.kind==='attorney'?'Attorney':'Other',name:v.name,sub:v.firm||v.specialty||'',last:v.lastContacted||'',phone:v.phone||'',email:v.email||'',type:v.kind==='cpa'?'CPA':v.kind==='attorney'?'ATT':'RS',active:v.active});
    return out;}
  const refById=()=>{const m=new Map();for(const r of refAll())m.set(r.id,r);return m;};
  function refField(ref,txt,selfId){const all=refAll().filter(r=>r.id!==selfId),cur=ref&&all.find(r=>r.id===ref);
    const order={Client:0,Contact:1,Realtor:2,CPA:3,Attorney:4,Other:5};
    all.sort((a,b)=>order[a.kind]-order[b.kind]||a.name.localeCompare(b.name));
    return `<div class="ref-field wide"><span class="ref-label">Referred by <small class="adm-muted">a contact, Realtor partner, CPA, attorney or other referral source</small></span>
      <div class="ref-row"><div class="ref-pick"><select name="referredByRef" class="ref-src" data-ls-ph="Search contacts, Realtors, CPAs, attorneys and other sources…" data-ls-noun="source" aria-label="Referred by"><option value="">— Not linked —</option>${all.map(r=>`<option value="${esc(r.id)}" ${r.id===ref?'selected':''}>${esc(r.kind)} · ${esc(r.name)}${r.sub?' · '+esc(r.sub):''} · ${esc(r.id)}</option>`).join('')}</select></div>
      <label class="ref-typed">or a name not in the list<input name="referredBy" maxlength="120" value="${esc(cur?'':txt)}" placeholder="Type a name"></label>
      <button type="button" class="adm-mini ghost" data-action="ref-new" title="Add this name to Vendors → Other Referral Sources so you can track and nurture them">+ New referral source</button></div></div>`;}
  /* Referral counts for a source, for the Partners / CPAs / Attorneys / Other tables. */
  let refMemo=null;
  function refStats(){if(refMemo&&Date.now()-refMemo.t<2000)return refMemo.m;const loans=MockAPI.getClosedLoans?MockAPI.getClosedLoans():[],m=new Map(),by=refById();
    const add=(key,o)=>{if(!m.has(key))m.set(key,{key,src:o,leads:[]});return m.get(key);};
    for(const l of crmAll()){const ref=l.referredByRef,txt=String(l.referredBy||'').trim();if(!ref&&!txt)continue;
      const src=ref&&by.get(ref);const g=src?add(ref,src):add('name:'+txt.toLowerCase(),{id:'',kind:'Not linked',name:txt,last:'',type:''});g.leads.push(l);}
    for(const r of by.values())if(r.type==='RS')add(r.id,r);
    for(const g of m.values()){const ids=new Set(g.leads.map(l=>l.id));const ls=loans.filter(c=>ids.has(c.leadId)||(c.coBorrowers||[]).some(b=>ids.has(b.leadId)));
      g.clients=g.leads.filter(l=>l.contactType==='Client').length;g.loans=ls.length;g.volume=ls.reduce((t,c)=>t+(Number(c.loanAmount)||0),0);
      g.latest=g.leads.map(l=>String(l.submittedAt||'').slice(0,10)).sort().pop()||'';g.year=g.leads.filter(l=>String(l.submittedAt||'')>=new Date(Date.now()-365*864e5).toISOString()).length;
      g.ago=g.src.last?rpDaysAgo(g.src.last):null;}
    refMemo={m,t:Date.now()};return m;}
  function refCountCell(id){const g=refStats().get(id),n=g?g.leads.length:0;return `<td data-sort="${n}">${n?`<button type="button" class="adm-link" data-action="ref-show" data-id="${esc(id)}" title="Open in Referral Sources">${n}</button>${g.clients?` <small class="adm-muted">${g.clients} client${g.clients===1?'':'s'}</small>`:''}`:'<span class="adm-muted">0</span>'}</td>`;}
  const money0=n=>'$'+Math.round(n||0).toLocaleString('en-US');
  function admReferrals(){const all=[...refStats().values()].filter(g=>g.leads.length||g.src.type==='RS'),f=A.ref||{},q=String(f.q||'').toLowerCase().trim();
    const stale=g=>g.src.type&&(g.ago==null||g.ago>90);
    const ls=all.filter(g=>(!q||[g.src.name,g.src.id,g.src.sub,...g.leads.map(l=>l.name)].join(' ').toLowerCase().includes(q))&&(!f.kind||g.src.kind===f.kind||(f.kind==='Contact'&&g.src.kind==='Client'))&&(!f.touch||stale(g)));
    ls.sort((a,b)=>b.leads.length-a.leads.length||b.clients-a.clients||a.src.name.localeCompare(b.src.name));
    const tot=all.reduce((t,g)=>t+g.leads.length,0),cl=all.reduce((t,g)=>t+g.clients,0);
    const kinds=['Client','Contact','Realtor','CPA','Attorney','Other','Not linked'];
    const row=g=>{const s=g.src,open=A.refOpen===(g.key);const late=stale(g);
      const nameBtn=s.type==='L'?`<button type="button" class="adm-link" data-action="crm-open-task-lead" data-id="${esc(s.id)}">${esc(s.name)}</button>`:s.id?`<button type="button" class="adm-link" data-action="id-open" data-id="${esc(s.id)}">${esc(s.name)}</button>`:`<b>${esc(s.name)}</b>`;
      return `<tr class="${open?'is-open':''}"><td data-sort="${esc(s.name.toLowerCase())}">${nameBtn}${s.id?` <small class="adm-muted">${esc(s.id)}</small>`:''}${s.phone||s.email?`<small class="ref-contact">${s.phone?`<a href="tel:${esc(s.phone.replace(/[^\d+]/g,''))}">${esc(s.phone)}</a>`:''}${s.phone&&s.email?' · ':''}${s.email?`<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`:''}</small>`:''}</td>
        <td><span class="ref-kind k-${slug(s.kind)}">${esc(s.kind)}</span></td>
        <td data-sort="${g.leads.length}">${g.leads.length?`<button type="button" class="adm-link" data-action="ref-toggle" data-id="${esc(g.key)}" aria-expanded="${open}">${g.leads.length} ${open?'▴':'▾'}</button>`:'<span class="adm-muted">0</span>'}</td>
        <td data-sort="${g.year}">${g.year||'<span class="adm-muted">0</span>'}</td>
        <td data-sort="${g.clients}">${g.clients||'<span class="adm-muted">0</span>'}${g.leads.length?` <small class="adm-muted">${Math.round(100*g.clients/g.leads.length)}%</small>`:''}</td>
        <td data-sort="${g.volume}">${g.loans?`${g.loans} · ${money0(g.volume)}`:'<span class="adm-muted">—</span>'}</td>
        <td data-sort="${esc(g.latest||'0000')}">${g.latest?esc(fmtDate(g.latest)):'<span class="adm-muted">—</span>'}</td>
        <td data-sort="${esc(s.last||'0000')}">${s.type?(s.last?`${esc(fmtDate(s.last))}<small class="adm-muted rp-ago ${late?'late':''}">${rpAgo(g.ago)}</small>`:'<span class="adm-muted rp-ago late">Never</span>'):'<span class="adm-muted">—</span>'}</td>
        <td class="rp-actions">${s.type?`<button type="button" class="adm-link" data-action="ref-touch" data-id="${esc(s.id)}" title="Record that you reached out today">Contacted today</button><button type="button" class="adm-link" data-action="ref-task" data-id="${esc(g.key)}" title="Add a follow-up task, such as a thank-you">Add task</button>`:`<button type="button" class="adm-link" data-action="ref-adopt" data-id="${esc(g.key)}" title="Add to Other Referral Sources and link these contacts, so you can track and nurture them">Make referral source</button>`}</td></tr>
        ${open?`<tr class="ref-sub"><td colspan="9"><ul>${g.leads.map(l=>`<li><button type="button" class="crm-inline-link" data-action="crm-open-task-lead" data-id="${esc(l.id)}">${esc(l.name||l.email)}</button> <span class="crm-reg ${l.contactType==='Client'?'crm-client':''}">${esc(l.contactType)}</span> <span class="adm-muted">${esc(l.status||'')} · came in ${esc(fmtDate(String(l.submittedAt||'').slice(0,10)))}</span></li>`).join('')}</ul></td></tr>`:''}`;};
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="admRefFilters" onsubmit="return false"><label class="adm-search"><input name="q" value="${esc(f.q||'')}" placeholder="Search sources or the people they referred…" aria-label="Search referral sources"></label>
        <select name="kind" aria-label="Type of source"><option value="">Any type</option>${kinds.map(k=>`<option ${f.kind===k?'selected':''}>${k}</option>`).join('')}</select>
        <label class="ref-chk"><input type="checkbox" name="touch" ${f.touch?'checked':''}> Not contacted in 90 days</label></form>
      <div class="crm-top-actions"><button type="button" class="adm-btn" data-action="ref-add">+ Add referral source</button><button type="button" class="adm-mini ghost" data-action="ref-export">Export CSV</button></div></div>
      <div class="ch-kpis"><div><span>REFERRAL SOURCES</span><b>${all.filter(g=>g.leads.length).length}</b></div><div><span>PEOPLE REFERRED</span><b>${tot}</b></div><div><span>BECAME CLIENTS</span><b>${cl}</b>${tot?`<small>${Math.round(100*cl/tot)}%</small>`:''}</div><div><span>NOT CONTACTED IN 90 DAYS</span><b>${all.filter(g=>g.leads.length&&stale(g)).length}</b></div></div>
      <p class="adm-muted ref-help">Everyone who has sent you a contact. Set <b>Referred by</b> in a contact's details. Sources can be contacts, Realtor partners, CPAs, attorneys, or anyone else under <b>Vendors → Other Referral Sources</b>. Names typed without a record show as <b>Not linked</b>.</p>
      ${ls.length?`<div class="adm-table-wrap"><table class="adm-table ref-table" data-total="${all.length}"><thead><tr><th>Source</th><th>Type</th><th>Referred</th><th>Last 12 months</th><th>Became clients</th><th>Closed loans</th><th>Latest referral</th><th>Last contacted</th><th></th></tr></thead><tbody>${ls.map(row).join('')}</tbody></table></div>`:`<p class="crm-empty">${all.length?'No referral sources match these filters.':'No referrals recorded yet. Open a contact and set <b>Referred by</b>.'}</p>`}`;}
  async function refDo(action,t){const id=t.dataset.id;
    if(action==='ref-toggle'){A.refOpen=A.refOpen===id?null:id;paint();return true;}
    if(action==='ref-show'){A.tab='referrals';A.refOpen=id;paint();admTop&&admTop();return true;}
    if(action==='ref-add'){A.tab='referrers';A.vdEdit='new';paint();admTop&&admTop();return true;}
    if(action==='ref-touch'){const s=refById().get(id);if(!s)return true;t.disabled=true;let res;
      if(s.type==='L'){const what=prompt(`What did you do to reach ${s.name}? This is saved as a note on their contact.`,'Checked in as a referral source.');if(what===null){t.disabled=false;return true;}res=await MockAPI.addNote(id,{kind:'call',body:what||'Checked in as a referral source.'});}
      else res=s.type==='RP'?await MockAPI.partnerContacted(id):await MockAPI.vendorContacted(id);
      feedback(res&&res.ok===false?res.error:`Last contacted for ${s.name} set to today.`);paint();return true;}
    if(action==='ref-task'){const g=refStats().get(id);if(!g)return true;const s=g.src,me=MockAPI.currentUser&&MockAPI.currentUser();
      Object.assign(A,{tab:'tasks',taskQ:'',taskSt:'',taskPri:'',taskOwner:'',taskCat:'',taskDue:'',taskLead:s.type==='L'?s.id:'',taskEdit:'new',taskFrom:null,
        taskCopy:{task:`Thank / check in with referral source ${s.name}`,description:g.leads.length?`Referred: ${g.leads.map(l=>l.name).join(', ')}.`:'',owner:me?.name||'',priority:'3',frequency:'One-time',status:'Not started',leadId:s.type==='L'?s.id:''}});
      paint();admTop&&admTop();setTimeout(()=>{const f=$('#admTaskForm');f?.scrollIntoView({block:'nearest',behavior:'smooth'});f?.elements.task?.focus({preventScroll:true});},0);return true;}
    if(action==='ref-adopt'){const g=refStats().get(id);if(!g)return true;if(!confirm(`Add ${g.src.name} to Other Referral Sources and link the ${g.leads.length} contact${g.leads.length===1?'':'s'} they referred?`))return true;
      t.disabled=true;const res=await MockAPI.saveVendor({kind:'referrer',name:g.src.name});if(res&&res.ok===false){feedback(res.error);t.disabled=false;return true;}
      for(const l of g.leads)await MockAPI.updateLead(l.id,{referredByRef:res.id});A.refOpen=null;feedback(`${g.src.name} added as ${res.id} and linked to ${g.leads.length} contact${g.leads.length===1?'':'s'}.`);paint();return true;}
    if(action==='ref-export'){const rows=[...refStats().values()].filter(g=>g.leads.length||g.src.type==='RS').map(g=>({Source:g.src.name,ID:g.src.id,Type:g.src.kind,Referred:g.leads.length,'Last 12 months':g.year,'Became clients':g.clients,'Closed loans':g.loans,'Loan volume':g.volume,'Latest referral':g.latest,'Last contacted':g.src.last||'','People referred':g.leads.map(l=>`${l.name} (${l.id})`).join('; ')}));download('sos-referral-sources.csv',toCSV(rows),'text/csv');feedback(`Exported ${rows.length}.`);return true;}
    if(action==='ref-new'){const box=t.closest('.ref-field'),typed=box?.querySelector('[name=referredBy]');const name=(typed?.value||'').trim()||prompt('Name of the new referral source (a friend, coworker or anyone who is not a contact):','');if(!name||!name.trim())return true;
      t.disabled=true;const res=await MockAPI.saveVendor({kind:'referrer',name:name.trim()});t.disabled=false;if(res&&res.ok===false){feedback(res.error);return true;}
      const sel=box.querySelector('select.ref-src');if(sel){sel.insertAdjacentHTML('beforeend',`<option value="${esc(res.id)}">Other · ${esc(name.trim())} · ${esc(res.id)}</option>`);sel.value=res.id;box.querySelectorAll('.lead-search,.lead-search-n').forEach(x=>x.remove());delete sel.dataset.ls;tblScan();sel.value=res.id;}
      if(typed)typed.value='';feedback(`${name.trim()} added to Other Referral Sources as ${res.id}. Save to link them.`);return true;}
    return false;}
  function refInput(e){const el=e.target,ff=el.closest&&el.closest('#admRefFilters');if(!ff||!el.name)return false;A.ref=A.ref||{};A.ref[el.name]=el.type==='checkbox'?el.checked:el.value;paint();setTimeout(()=>{const x=$('#admRefFilters [name='+el.name+']');if(x&&el.name==='q'){x.focus();x.setSelectionRange(x.value.length,x.value.length);}},0);return true;}
  const crmLeadLabel=x=>([x.firstName,x.middleName,x.lastName].filter(Boolean).join(' ')||x.name||x.email||x.id);
  function crmSpouseSelect(self,cur){const ls=crmAll().filter(x=>x.id!==(self&&self.id)&&(!x.archived||x.id===cur)).sort((a,b)=>crmLeadLabel(a).localeCompare(crmLeadLabel(b)));
    return `<select name="spouseId"><option value="">— None —</option>${ls.map(x=>{const other=x.spouseId&&x.spouseId!==(self&&self.id)?crmSpouse(x):null;return `<option value="${esc(x.id)}" ${x.id===cur?'selected':''}>${esc(crmLeadLabel(x))}${x.email?' · '+esc(x.email):''}${other?' (now linked to '+esc(crmLeadLabel(other))+')':''}</option>`;}).join('')}</select>`;}
  function crmAddForm(){const v=k=>esc(C.draft[k]||''),opt=(list,sel)=>list.map(x=>`<option ${x===sel?'selected':''}>${esc(x)}</option>`).join('');
    return `<form class="crm-panel crm-add" id="crmAddForm"><header><h3>Add a contact</h3><button type="button" class="adm-link" data-action="crm-add">Cancel</button></header>
      ${C.dupe?`<p class="crm-warn">A contact with this name and email already exists. <button type="button" class="adm-link" data-action="crm-open" data-id="${esc(C.dupe)}">Open that contact</button></p>`:''}
      <div class="crm-grid">
        <label>First name<input name="firstName" autocomplete="off" maxlength="60" value="${v('firstName')}"></label><label>Middle name<input name="middleName" autocomplete="off" maxlength="60" value="${v('middleName')}"></label><label>Last name<input name="lastName" autocomplete="off" maxlength="80" value="${v('lastName')}"></label><label>Spouse<span class="crm-hint">pick from contacts</span>${crmSpouseSelect(null,C.draft.spouseId||'')}</label><label>Date of birth<input name="dateOfBirth" type="date" min="1900-01-01" max="${MockAPI.localDay(new Date())}" value="${v('dateOfBirth')}"></label>${refField(C.draft?.referredByRef||'',C.draft?.referredBy||'','')}<datalist id="crmReferrers">${[...new Set(crmAll().map(x=>x.referredBy).concat(crmAll().map(x=>x.name)).filter(Boolean))].sort().map(x=>`<option value="${esc(x)}">`).join('')}</datalist><label>Credit score (last known)<input name="creditScore" type="number" min="300" max="850" step="1" inputmode="numeric" placeholder="300–850" value="${v('creditScore')}"></label><label>Score as of<input name="creditScoreDate" type="date" min="1990-01-01" max="${MockAPI.localDay(new Date())}" value="${v('creditScoreDate')}"></label><label>Email<input name="email" type="email" autocomplete="off" value="${v('email')}"></label><label>Phone<input name="phone" type="tel" autocomplete="off" value="${v('phone')}"></label>
        <label>Type<select name="type">${opt(MockAPI.LEAD_TYPES,C.draft.type||'Buyer')}</select></label><label>Transaction type<select name="transactionType"><option value=""></option>${opt(MockAPI.TRANSACTION_TYPES,C.draft.transactionType||'')}</select></label><label>Stage<select name="status">${opt(MockAPI.LEAD_STATUSES,C.draft.status||'New')}</select></label><label>Source<input name="source" placeholder="Referral, open house…" value="${v('source')}"></label>
        <label>Assigned to<select name="assignedTo"><option value="">Unassigned</option>${opt(crmOwners(),C.draft.assignedTo||'')}</select></label><label>Next follow-up<input name="nextFollowUp" type="date" value="${v('nextFollowUp')}"></label><label>Tags<input name="tags" placeholder="Comma separated" value="${v('tags')}"></label>
        <label class="wide">First note<textarea name="message" rows="2" placeholder="How you met, what they are looking for…">${v('message')}</textarea></label>
      </div><div class="crm-form-foot"><button class="adm-mini">Save contact</button></div></form>`;}

  function crmImportPanel(){const r=C.imports;
    return `<section class="crm-panel"><header><h3>Import contacts</h3><button type="button" class="adm-link" data-action="crm-import">Close</button></header>
      <p class="adm-muted">Upload a CSV or Excel file with a header row. Recognized columns: First name, Last name (or a single Name, split at the first space), Date of birth (YYYY-MM-DD or MM/DD/YYYY), Referred by, Credit score (300–850), Score as of, Email, Phone, Type, Transaction type (exactly Home, Loan or Both Home and Loans), Middle name, Spouse, Stage, Source, Tags, Assigned to, Follow-up date, Notes. A row with the same name and email as a contact already in the CRM is not added again; instead, any details that contact is missing are filled in.</p>
      <div class="crm-form-foot left"><label class="adm-mini"><input type="file" id="crmImportFile" accept=".csv,.xlsx,.xls" hidden>Choose file</label><button type="button" class="adm-link" data-action="crm-import-template">Download a template</button></div>
      ${r.length?`<ul class="crm-import-log">${r.map(x=>`<li class="${x.state}">${esc(x.text)}</li>`).join('')}</ul>`:''}</section>`;}

  /* ---------- Dashboard ---------- */
  function crmDashboard(){const all=crmAll().filter(l=>!l.archived),t=crmToday(),wk=Date.now()-7*86400000,year=String(new Date().getFullYear());
    const due=all.filter(l=>l.nextFollowUp&&l.nextFollowUp<=t&&crmOpenLead(l)).sort((a,b)=>a.nextFollowUp.localeCompare(b.nextFollowUp));
    const tasks=MockAPI.getTasks().filter(x=>x.leadId&&x.status!=='Done'&&x.dueDate&&x.dueDate<=t);
    const fresh=all.filter(l=>l.status==='New').sort((a,b)=>String(b.submittedAt).localeCompare(String(a.submittedAt)));
    const hot=all.filter(l=>crmOpenLead(l)&&(l.score||0)>=25).sort((a,b)=>(b.score||0)-(a.score||0));
    const kpi=(label,value,note,act,cls='')=>`<button type="button" class="crm-kpi ${cls}" ${act}><span>${label}</span><b>${value}</b><small>${note}</small></button>`;
    const leadRow=(l,extra)=>`<li><button type="button" class="crm-mini-lead" data-action="crm-open" data-id="${esc(l.id)}"><span class="crm-avatar">${esc(initials(l.name||l.email||'?'))}</span><span><b>${esc(l.name||l.email||'Unnamed contact')}</b><small>${extra}</small></span></button>${crmHeat(l)}</li>`;
    const stages=MockAPI.LEAD_STATUSES.map(s=>[s,all.filter(l=>l.status===s).length]),max=Math.max(1,...stages.map(x=>x[1]));
    const srcMap={};all.forEach(l=>{const k=String(l.source||'unknown').replace(/-/g,' ');srcMap[k]=(srcMap[k]||0)+1;});const srcs=Object.entries(srcMap).sort((a,b)=>b[1]-a[1]).slice(0,8),smax=Math.max(1,...srcs.map(x=>x[1]));
    const recent=[...all].sort((a,b)=>String(b.lastActivity||'').localeCompare(String(a.lastActivity||''))).slice(0,6);
    return `<div class="crm-kpis">
        ${kpi('New this week',all.filter(l=>Date.parse(l.submittedAt)>=wk).length,'leads received','data-action="crm-view" data-view="list" data-sort="newest"')}
        ${kpi('Not contacted',fresh.length,'still in New','data-action="crm-filter" data-stage="New"',fresh.length?'warn':'')}
        ${kpi('Follow-ups due',due.length+tasks.length,`${due.filter(l=>l.nextFollowUp<t).length} overdue`,'data-action="crm-view" data-view="list" data-sort="follow"',due.some(l=>l.nextFollowUp<t)?'late':'')}
        ${kpi('Hot leads',all.filter(l=>l.heat==='Hot'&&crmOpenLead(l)).length,'score 50 or more','data-action="crm-filter" data-heat="Hot"')}
        ${kpi('In play',all.filter(l=>['Touring','Under contract'].includes(l.status)).length,'touring or under contract','data-action="crm-view" data-view="pipeline"')}
        ${kpi('Clients',all.filter(l=>l.contactType==='Client').length,`${all.filter(l=>l.contactType==='Client'&&String(l.clientSince||'').startsWith(year)).length} new this year · ${all.filter(l=>crmOpenLead(l)&&(l.tags||[]).includes('Repeat client')).length} repeat open`,'data-action="crm-filter" data-kind="Client"')}
        ${kpi('In escrow',all.filter(crmInEscrow).length,'under contract · Client at closing','data-action="crm-filter" data-kind="Escrow"')}
        ${rfData()?kpi('In refi range',rfData().summary.hot+rfData().summary.warm,`${rfData().summary.hot} hot · ${rfData().summary.warm} warm`,'data-action="rf-open-list" data-st="active"',rfData().summary.hot?'warn':''):''}
      </div>
      <div class="crm-dash">
        <section class="crm-panel"><header><h3>Follow up today</h3><span class="adm-muted">${due.length+tasks.length} due</span></header><ul class="crm-mini-list">${due.slice(0,8).map(l=>leadRow(l,`${l.nextFollowUp<t?'<em class="late">Overdue</em> · ':''}Follow-up ${esc(crmDate(l.nextFollowUp))} · ${esc(l.status)}`)).join('')}${tasks.slice(0,6).map(x=>{const l=crmAll().find(y=>y.id===x.leadId);return l?leadRow(l,`Task: ${esc(x.task)} · due ${esc(crmDate(x.dueDate))}`):'';}).join('')}</ul>${due.length+tasks.length?'':'<p class="crm-empty">Nothing due. Nice work.</p>'}</section>
        <section class="crm-panel"><header><h3>New and not contacted</h3><button type="button" class="adm-link" data-action="crm-filter" data-stage="New">View all</button></header><ul class="crm-mini-list">${fresh.slice(0,8).map(l=>leadRow(l,`${esc(l.type)} · ${esc(String(l.source||'').replace(/-/g,' '))} · ${esc(crmRel(l.submittedAt))}`)).join('')}</ul>${fresh.length?'':'<p class="crm-empty">Every new lead has been contacted.</p>'}</section>
        <section class="crm-panel"><header><h3>Heating up</h3><button type="button" class="adm-link" data-action="crm-view" data-view="list" data-sort="score">By score</button></header><ul class="crm-mini-list">${hot.slice(0,8).map(l=>leadRow(l,`${l.views||0} views · ${l.saves||0} saved · active ${esc(crmRel(l.lastActivity))}`)).join('')}</ul>${hot.length?'':'<p class="crm-empty">No warm or hot leads yet. Scores rise as leads view, save and search homes.</p>'}</section>
        <section class="crm-panel"><header><h3>Pipeline</h3><button type="button" class="adm-link" data-action="crm-view" data-view="pipeline">Open board</button></header><div class="crm-bars">${stages.map(([s,n])=>`<button type="button" data-action="crm-filter" data-stage="${esc(s)}"><span>${esc(s)}</span><i><em style="width:${Math.round(n/max*100)}%;background:${CRM_ST[s]||'#c9a24e'}"></em></i><b>${n}</b></button>`).join('')}</div></section>
        <section class="crm-panel"><header><h3>Lead sources</h3></header><div class="crm-bars">${srcs.map(([s,n])=>`<button type="button" data-action="crm-filter" data-src="${esc(all.find(l=>String(l.source||'unknown').replace(/-/g,' ')===s)?.source||'')}"><span>${esc(s)}</span><i><em style="width:${Math.round(n/smax*100)}%"></em></i><b>${n}</b></button>`).join('')||'<p class="crm-empty">No contacts yet.</p>'}</div></section>
        ${rfCrmPanel()}
        <section class="crm-panel"><header><h3>Recently active</h3></header><ul class="crm-mini-list">${recent.map(l=>leadRow(l,`Last activity ${esc(crmRel(l.lastActivity))}`)).join('')}</ul></section>
      </div>`;}

  /* ---------- Save buttons at the top as well as the bottom ----------
     Every longer form (4 or more fields) gets a copy of its bottom buttons (Save, and Cancel/Close when there is
     one) at the top, next to its title. The copies are the same buttons, so they work the same way. */
  const TOP_SKIP='.adm-filters,#admTaskForm,#studioAuthForm,#studioCodeForm,#studioTwofaForm,#crmTaskForm,#tfConfirmForm,#tfCheckForm,#licForm,[data-notop],.tf-row';
  function topSaves(){document.querySelectorAll('#studioOverlay form:not([data-top]),.studio-overlay form:not([data-top])').forEach(f=>{f.dataset.top='1';
      if(f.matches(TOP_SKIP)||f.closest('[data-notop]'))return;
      const fields=f.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea,.rt-edit');if(fields.length<4)return;
      const subs=[...f.querySelectorAll('button[type=submit],button:not([type])')].filter(b=>!b.closest('.tf-row,.rt-bar,.sp-bar'));if(!subs.length)return;
      const save=subs[subs.length-1],row=save.parentElement;
      const cancel=row&&[...row.querySelectorAll('button[type=button],a')].find(b=>/^\s*(cancel|close)\s*$/i.test(b.textContent));
      const bar=document.createElement('div');bar.className='top-acts';bar.setAttribute('role','group');bar.setAttribute('aria-label','Form actions');
      const s2=save.cloneNode(true);s2.type='submit';s2.removeAttribute('id');s2.classList.add('top-save');bar.appendChild(s2);
      if(cancel){const c2=cancel.cloneNode(true);c2.removeAttribute('id');bar.appendChild(c2);}
      // Next to the title when the form has one, otherwise at the very top.
      const head=f.querySelector(':scope > header, :scope > fieldset > legend, :scope > h3, :scope > h2, :scope > .adm-edit-head');
      if(head&&head.tagName==='HEADER'){head.appendChild(bar);head.classList.add('has-top-acts');}
      else if(head){head.after(bar);}else f.prepend(bar);
      // Keep the top button's label in step with the bottom one (e.g. Saving…, Save task / Close).
      new MutationObserver(()=>{if(s2.textContent!==save.textContent)s2.textContent=save.textContent;s2.disabled=save.disabled;s2.hidden=save.hidden;}).observe(save,{childList:true,characterData:true,subtree:true,attributes:true});});}

  /* ---------- Record IDs are links in every table ----------
     Any record ID shown as plain text in an admin table (a contact L-0001, closed loan M-0001, closed home H-0001,
     lost loan X-0001, payments LP-/CP-, partner RP-, CPA-/ATT- vendors, builder offer BO-, deal D-) or an MLS number
     becomes a link that opens that record in View mode, switching screens when needed. */
  const ID_KINDS=[[/^L-\d{3,}$/,'lead'],[/^M-\d{3,}$/,'loans','cl-edit'],[/^H-\d{3,}$/,'closed','ch-edit'],[/^X-\d{3,}$/,'lost','ls-edit'],[/^LP-[\w-]{3,}$/,'loanpays','lp-edit'],
    [/^CP-[\w-]{3,}$/,'payments','cp-edit'],[/^RP-[\w-]{3,}$/,'partners','rp-edit'],[/^CPA-\d{3,}$/,'cpas','vd-edit'],[/^ATT-\d{3,}$/,'attorneys','vd-edit'],[/^RS-\d{3,}$/,'referrers','vd-edit'],[/^SH-\d{3,}$/,'showings','sh-open'],[/^BO-[\w-]{3,}$/,'buildrates','br-edit'],[/^D-[\w-]{3,}$/,'deals','deal-edit']];
  const ID_RE=/\b(L-\d{3,}|M-\d{3,}|H-\d{3,}|X-\d{3,}|LP-[\w-]{3,}|CP-[\w-]{3,}|RP-[\w-]{3,}|CPA-\d{3,}|ATT-\d{3,}|RS-\d{3,}|SH-\d{3,}|BO-[\w-]{3,}|D-[\w-]{3,})\b|MLS\s?#\s?(\d{5,})/g;
  const ID_SKIP='a,button,select,option,input,textarea,label,form,[data-action],[data-property],[contenteditable],.id-link,thead,.tbl-frow,script,style';
  function idLinkify(){document.querySelectorAll('#studioOverlay .adm-main table tbody td:not([data-idl])').forEach(td=>{td.dataset.idl='1';if(td.querySelector('form')||td.closest('.guide'))return;
      const mlsCol=(()=>{const tr=td.parentElement,t=td.closest('table'),i=[...tr.children].indexOf(td),h=t&&t.querySelector('thead tr:first-child')?.children[i];return h&&/^\s*MLS\s*#?\s*$/i.test(h.textContent);})();
      const tw=document.createTreeWalker(td,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement&&n.parentElement.closest(ID_SKIP)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});const nodes=[];let n;while((n=tw.nextNode()))nodes.push(n);
      for(const node of nodes){const text=node.nodeValue;let m,last=0,frag=null;ID_RE.lastIndex=0;
        const pieces=[];while((m=ID_RE.exec(text))){const id=m[1],mls=m[2];pieces.push([m.index,m[0].length,id?{id}:{mls}]);}
        if(!pieces.length&&mlsCol&&/^\s*\d{5,}\s*$/.test(text))pieces.push([text.search(/\d/),text.trim().length,{mls:text.trim()}]);
        if(!pieces.length)continue;frag=document.createDocumentFragment();
        for(const [at,len,x] of pieces){frag.append(text.slice(last,at));const b=document.createElement('button');b.type='button';b.className='id-link';b.dataset.action='id-open';
          if(x.id){b.dataset.id=x.id;b.title='Open '+x.id;}else{b.dataset.mls=x.mls;b.title='Open listing MLS #'+x.mls;}b.textContent=text.slice(at,at+len);frag.append(b);last=at+len;}
        frag.append(text.slice(last));node.replaceWith(frag);}
      /* Dec 25, 2026: in a home cell (photo, name, MLS #, address), the name and the address open the listing too. */
      td.querySelectorAll('.adm-home').forEach(home=>{const ml=home.querySelector('.id-link[data-mls]');if(!ml)return;
        home.querySelectorAll(':scope > span > b, :scope > span > small').forEach(el=>{if(el.children.length||!el.textContent.trim()||/\$|MLS\s?#/.test(el.textContent))return;
          const b=document.createElement('button');b.type='button';b.className='id-link id-addr';b.dataset.action='id-open';b.dataset.mls=ml.dataset.mls;b.title='Open listing MLS #'+ml.dataset.mls;b.textContent=el.textContent;el.replaceChildren(b);});});});}
  async function idOpen(t){vwIntent='view';vwIntentAt=Date.now();
    if(t.dataset.mls){return admAction('pc-open',{dataset:{mls:t.dataset.mls,key:''},set disabled(v){},get disabled(){return false;}});}
    const id=t.dataset.id,k=ID_KINDS.find(([re])=>re.test(id));if(!k)return true;
    if(k[1]==='lead'){A.tab='leads';C.view='list';C.add=false;crmLoad(id);paint();root.scrollTo({top:0,behavior:'instant'});return true;}
    A.tab=k[1];paint();vwIntent='view';vwIntentAt=Date.now();await admAction(k[2],{dataset:{id,action:k[2]},closest:()=>null,textContent:'',set disabled(v){},get disabled(){return false;}});return true;}

  /* ---------- View mode for records ----------
     An existing record opened from a table (by its ID or name, or the View button) shows read-only first, with Edit
     buttons at the top and bottom. The row's Edit button, and new records, open straight in edit mode. */
  const VW_FORMS=['admTaskForm','admEditForm','admClosedForm','admLoanForm','admLoanPayForm','admPayForm','admLostForm','admPartnerForm','admVendorForm','admRateForm','brOfferForm','admDealForm','admRentalForm'];
  const VW_ACTS=['adm-task-edit','adm-edit','cl-edit','ch-edit','vd-edit','ls-edit','lp-edit','cp-edit','rp-edit','br-edit','deal-edit','tr-edit'];
  let vwIntent='view',vwIntentAt=0;const vwEditKeys=new Set();
  const vwKey=f=>f.id+':'+(f.dataset.id||f.dataset.key||(f.querySelector('h3,legend')||{}).textContent||'');
  const vwIsNew=f=>{if(f.id==='admTaskForm')return !f.dataset.id;const t=((f.querySelector('header h3,legend')||{}).textContent||'').trim();return /^(add|new)\b/i.test(t);};
  // Remember how a record was opened: the Edit button means edit; an ID, a name or View means view.
  // On window, in the capture phase, so it runs before the click opens the form.
  const vwNote=e=>{const b=e.target.closest&&e.target.closest(VW_ACTS.map(a=>`[data-action="${a}"]`).join(','));if(!b||b.closest('form'))return;
    vwIntent=b.dataset.vwOpen==='view'?'view':/^\s*(edit|update)\s*$/i.test(b.textContent)?'edit':'view';vwIntentAt=Date.now();};
  window.addEventListener('pointerdown',vwNote,true);window.addEventListener('click',vwNote,true);window.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')vwNote(e);},true);
  function vwScan(){const live=new Set();
    // A View button beside each row's Edit button where the row has no ID or name to click.
    document.querySelectorAll(VW_ACTS.filter(a=>a!=='adm-task-edit').map(a=>`table [data-action="${a}"]:not([data-vw-done])`).join(',')).forEach(b=>{b.dataset.vwDone='1';
      if(!/^\s*edit\s*$/i.test(b.textContent)||!b.dataset.id&&!b.dataset.key)return;const row=b.closest('tr');
      if(row&&[...row.querySelectorAll(`[data-action="${b.dataset.action}"]`)].some(x=>x!==b&&!/^\s*(edit|close|\+)/i.test(x.textContent)))return;
      const v=b.cloneNode(true);v.textContent='View';v.dataset.vwOpen='view';v.classList.add('vw-view-btn');v.removeAttribute('data-vw-done');v.dataset.vwDone='1';b.before(v);});
    document.querySelectorAll(VW_FORMS.map(id=>'#'+id).join(',')).forEach(f=>{const k=vwKey(f);live.add(k);if(f.dataset.vw)return;f.dataset.vw='1';
      if(vwIsNew(f)){vwEditKeys.add(k);return;}
      if(vwEditKeys.has(k))return;
      if(Date.now()-vwIntentAt<2500&&vwIntent==='edit'){vwEditKeys.add(k);return;}
      vwEnter(f);});
    for(const k of [...vwEditKeys])if(!live.has(k))vwEditKeys.delete(k);}
  function vwEnter(f){f.classList.add('vw-on');
    /* Text fields are read-only (not disabled) so their text can be selected and copied; drop-downs and boxes are disabled. */
    f.querySelectorAll('input,select,textarea').forEach(el=>{if(el.type==='hidden'||el.disabled||el.readOnly)return;
      if(el.tagName==='TEXTAREA'||(el.tagName==='INPUT'&&!/^(checkbox|radio|range|color|file|button|submit)$/.test(el.type))){el.readOnly=true;el.dataset.vwRo='1';}else{el.disabled=true;}el.dataset.vwDis='1';
      // Empty fields read "—" (dates too, instead of mm/dd/yyyy).
      if(!el.value&&el.tagName!=='SELECT'&&!/^(checkbox|radio|range|color|file)$/.test(el.type)){el.dataset.vwPh=el.getAttribute('placeholder')??'';el.placeholder='—';if(/^(date|datetime-local|month|time|week|number)$/.test(el.type)){el.dataset.vwType=el.type;el.type='text';}}});
    // "Edit task" / "Edit closed loan" read "View …" while viewing.
    const ttl=f.querySelector('legend.tk-legend > span')||f.querySelector('header h3')||f.querySelector('legend');const tn=ttl&&[...ttl.childNodes].find(n=>n.nodeType===3&&/^\s*Edit\b/.test(n.nodeValue));if(tn){tn.dataset=null;f._vwTitle=[tn,tn.nodeValue];tn.nodeValue=tn.nodeValue.replace(/^(\s*)Edit\b/,'$1View');}
    f.querySelectorAll('[contenteditable="true"]').forEach(el=>{el.contentEditable='false';el.dataset.vwCe='1';});
    const btn=()=>{const b=document.createElement('button');b.type='button';b.className='studio-btn vw-edit adm-mini';b.dataset.vwEdit='1';b.textContent='Edit';b.title='Switch to editing';return b;};
    const head=f.querySelector('.tk-head-acts')||f.querySelector('header')||f.querySelector('legend');
    if(head){const b=btn();const cancel=head.querySelector('[data-action$="-cancel"],[data-action="adm-task-edit"]');cancel?cancel.before(b):head.appendChild(b);}
    const foot=[...f.querySelectorAll('.adm-edit-actions,.ch-actions,.crm-form-foot,.adm-actions,footer')].pop();
    const b2=btn();if(foot)foot.prepend(b2);else{const d=document.createElement('div');d.className='vw-foot';d.appendChild(b2);f.appendChild(d);}
    f.querySelectorAll('[data-action$="-cancel"],[data-action="adm-task-edit"][data-id=""]').forEach(c=>{if(/cancel/i.test(c.textContent))c.textContent='Close';});
    const tag=document.createElement('span');tag.className='vw-tag';tag.textContent='View only';(f.querySelector('legend.tk-legend > span')||f.querySelector('header h3')||f.querySelector('legend')||f).appendChild(tag);}
  function vwExit(f,focusEl){vwEditKeys.add(vwKey(f));f.classList.remove('vw-on');
    f.querySelectorAll('[data-vw-dis]').forEach(el=>{if(el.dataset.vwRo){el.readOnly=false;delete el.dataset.vwRo;}else el.disabled=false;delete el.dataset.vwDis;
      if('vwPh' in el.dataset){if(el.dataset.vwType){el.type=el.dataset.vwType;delete el.dataset.vwType;}el.dataset.vwPh?el.placeholder=el.dataset.vwPh:el.removeAttribute('placeholder');delete el.dataset.vwPh;}});
    if(f._vwTitle){f._vwTitle[0].nodeValue=f._vwTitle[1];f._vwTitle=null;}
    f.querySelectorAll('[data-vw-ce]').forEach(el=>{el.contentEditable='true';delete el.dataset.vwCe;});
    f.querySelectorAll('[data-vw-edit],.vw-tag,.vw-foot').forEach(x=>x.remove());
    f.querySelectorAll('[data-action$="-cancel"],[data-action="adm-task-edit"][data-id=""]').forEach(c=>{if(c.textContent==='Close'&&!f.dataset.dirty)c.textContent='Cancel';});
    (focusEl&&!focusEl.disabled?focusEl:f.querySelector('input:not([type=hidden]):not([disabled]),select,textarea,.rt-edit'))?.focus();}
  document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-vw-edit]');if(!b)return;e.preventDefault();e.stopPropagation();vwExit(b.closest('form'));},true);
  // Double-click a field in view mode to start editing it.
  // Nothing is saved from View mode (Enter in a read-only field would otherwise submit the form).
  document.addEventListener('submit',e=>{if(e.target.classList&&e.target.classList.contains('vw-on')){e.preventDefault();e.stopImmediatePropagation();}},true);
  document.addEventListener('dblclick',e=>{const f=e.target.closest&&e.target.closest('form.vw-on');if(!f)return;
    // A double-click on text selects a word (for copying); it switches to editing only on a drop-down or box.
    if(e.target.closest('[data-vw-ro],.rt-edit,.rt-view')||String(window.getSelection&&window.getSelection()||'').trim())return;
    const lab=e.target.closest('label,.studio-field,.rt-wrap');
    const el=lab&&lab.querySelector('input:not([type=hidden]),select,textarea,.rt-edit');vwExit(f,el);});

  /* ---------- Spelling ----------
     Free-text fields (task, task description, notes, messages) are checked against an English dictionary a moment
     after typing stops. Names are not flagged: every contact, user, vendor and partner name is known, and a
     capitalized word in the middle of a sentence is taken as a name. "Add to dictionary" is shared by admins
     (saved on the server); visitors' added words stay in their browser. The browser's own underlining is turned off
     in these fields so names are not marked there either. */
  const SP_FIELDS='textarea:not([data-nospell]),.rt-edit,input[name=task],input[name=subject],input[name=title],input[name=newNote]';
  const SP_OFF='input[name*=name i],input[name*=email i],input[name*=address i],input[name*=phone i],input[type=search],input[name=q],input[name*=street i],input[name*=city i]';
  let SP_DICT=null,SP_LOAD=null,spNames=null,spNamesAt=0,spSeq=0;const spIgnored=new Set();
  const spLoad=()=>SP_LOAD||(SP_LOAD=fetch('assets/spell-en.txt?v=1').then(r=>r.ok?r.text():'').then(t=>{SP_DICT=new Set(t.split('\n'));}).catch(()=>{SP_DICT=new Set();}));
  function spNameSet(){if(spNames&&Date.now()-spNamesAt<30000)return spNames;const s=new Set(),add=v=>String(v||'').toLowerCase().split(/[^a-z']+/).forEach(w=>{if(w.length>1)s.add(w.replace(/'s$/,''));});
    const each=(f,fn)=>{try{(f()||[]).forEach(fn);}catch{}};
    each(()=>MockAPI.getLeads(),l=>{add(l.firstName);add(l.middleName);add(l.lastName);add(l.name);add(l.referredBy);});
    each(()=>MockAPI.getUsers(),u=>{add(u.name);});each(()=>MockAPI.getVendors&&MockAPI.getVendors(),v=>{add(v.name);add(v.company);add(v.firm);});
    each(()=>MockAPI.getPartners&&MockAPI.getPartners(),p=>{add(p.name);add(p.firstName);add(p.lastName);add(p.brokerage);});
    each(()=>MockAPI.getTasks(),t=>{add(t.owner);add(t.subOwner);});
    each(()=>MockAPI.getClosedLoans(),r=>{add(r.firstName);add(r.lastName);add(r.builderName);add(r.city);});each(()=>MockAPI.getClosed(),r=>{add(r.firstName);add(r.lastName);add(r.builderName);add(r.city);});
    MockAPI.getSpellWords().forEach(w=>s.add(String(w).toLowerCase()));spNames=s;spNamesAt=Date.now();return s;}
  function spKnown(w){const lw=w.toLowerCase().replace(/’/g,"'");if(SP_DICT.has(lw))return true;const b=lw.replace(/'s$|s'$|'$/,'');if(b!==lw&&SP_DICT.has(b))return true;
    if(lw.includes('-'))return lw.split('-').every(p=>!p||SP_DICT.has(p)||spNames.has(p));return false;}
  function spCheck(text){const out=new Map(),names=spNameSet(),re=/[A-Za-z][A-Za-z'’\-]*[A-Za-z]|[A-Za-z]/g;let m;
    while((m=re.exec(text))){const w=m[0],i=m.index,lw=w.toLowerCase().replace(/’/g,"'");if(w.length<3||out.has(w))continue;
      const before=text.slice(Math.max(0,i-1),i),after=text[i+w.length]||'';if(/[\d@\/_.]/.test(before)||/[\d@_]/.test(after))continue;
      const chunk=text.slice(text.lastIndexOf(' ',i)+1,(text.indexOf(' ',i)+1||text.length+1)-1);if(/@|:\/\/|www\.|\.(com|net|org|gov|io)\b/i.test(chunk))continue;
      if(/^[A-Z'\-]+$/.test(w)&&w.length<=6)continue;                          // acronyms: HOA, PITI, ETA
      if(spKnown(w)||names.has(lw)||names.has(lw.replace(/'s$/,''))||spIgnored.has(lw))continue;
      const startOfSentence=/(^|[\n.!?:;•\-–*]\s*|^\s*\d+[.)]\s*)$/.test(text.slice(Math.max(0,i-6),i))||i===0;
      if(/^[A-Z]/.test(w)&&!startOfSentence)continue;                          // a capitalized word mid-sentence: a name
      out.set(w,i);}
    return [...out.keys()];}
  function spSuggest(w){const lw=w.toLowerCase(),A='abcdefghijklmnopqrstuvwxyz',e1=s=>{const r=new Set();for(let i=0;i<=s.length;i++){const a=s.slice(0,i),b=s.slice(i);if(b)r.add(a+b.slice(1));if(b.length>1)r.add(a+b[1]+b[0]+b.slice(2));for(const c of A){if(b)r.add(a+c+b.slice(1));r.add(a+c+b);}}return r;};
    const one=e1(lw);let found=[...one].filter(x=>SP_DICT.has(x));
    if(!found.length&&lw.length<=12){const f=new Set();for(const x of one)for(const y of e1(x))if(SP_DICT.has(y))f.add(y);found=[...f];}
    // Most typos are a missing letter, then two letters swapped, then a wrong letter, then an extra letter.
    const kind=x=>x.length===lw.length+1?0:x.length===lw.length&&[...x].sort().join('')===[...lw].sort().join('')?1:x.length===lw.length?2:x.length===lw.length-1?3:4;
    found.sort((a,b)=>kind(a)-kind(b)||(a[0]===lw[0]?0:1)-(b[0]===lw[0]?0:1)||Math.abs(a.length-lw.length)-Math.abs(b.length-lw.length)||a.localeCompare(b));
    const shape=x=>w===w.toUpperCase()?x.toUpperCase():/^[A-Z]/.test(w)?x[0].toUpperCase()+x.slice(1):x;return found.slice(0,3).map(shape);}
  const spText=el=>el.classList.contains('rt-edit')?el.innerText:el.value;
  const spReRe=w=>new RegExp('(^|[^A-Za-z\'’])('+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')(?![A-Za-z\'’])','g');
  function spReplace(el,w,to){const re=spReRe(w);
    if(el.classList.contains('rt-edit')){const tw=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;while((n=tw.nextNode()))if(re.test(n.nodeValue)){re.lastIndex=0;n.nodeValue=n.nodeValue.replace(re,(m,a)=>a+to);}}
    else el.value=el.value.replace(re,(m,a)=>a+to);
    el.dispatchEvent(new Event('input',{bubbles:true}));}
  function spBarFor(el){const host=el.classList.contains('rt-edit')?el.closest('.rt-wrap'):el;let bar=host.nextElementSibling;if(!bar||!bar.classList.contains('sp-bar'))bar=null;return {host,bar};}
  async function spRun(el){const seq=++spSeq;el.dataset.spSeq=seq;await spLoad();if(el.dataset.spSeq!=seq||!el.isConnected)return;
    const bad=SP_DICT.size?spCheck(spText(el)):[];let {host,bar}=spBarFor(el);
    if(!bad.length){bar?.remove();return;}
    if(!bar){bar=document.createElement('div');bar.className='sp-bar';bar.setAttribute('role','status');host.after(bar);}
    bar._field=el;
    bar.innerHTML=`<span class="sp-h">Check spelling:</span>${bad.slice(0,8).map(w=>{const sg=spSuggest(w);return `<span class="sp-item"><s>${esc(w)}</s>${sg.length?' → '+sg.map(x=>`<button type="button" class="sp-fix" data-sp-word="${esc(w)}" data-sp-to="${esc(x)}" title="Change to ${esc(x)}">${esc(x)}</button>`).join(''):' <i>no suggestion</i>'}<button type="button" class="sp-act" data-sp-ign="${esc(w)}" title="Ignore this word for now">Ignore</button><button type="button" class="sp-act" data-sp-add="${esc(w)}" title="Never flag this word again">Add to dictionary</button></span>`;}).join('')}${bad.length>8?`<span class="sp-more">+${bad.length-8} more</span>`:''}`;}
  const spTimers=new WeakMap();
  document.addEventListener('focusin',e=>{const el=e.target;if(!el.matches)return;
    if(el.matches(SP_OFF))el.spellcheck=false;
    if(el.matches(SP_FIELDS)&&!el.closest('[data-nospell]')){el.spellcheck=false;if(spText(el).trim())spRun(el);}});
  document.addEventListener('input',e=>{const el=e.target.closest&&e.target.closest(SP_FIELDS);if(!el||el.closest('[data-nospell]'))return;clearTimeout(spTimers.get(el));spTimers.set(el,setTimeout(()=>spRun(el),900));});
  document.addEventListener('mousedown',e=>{if(e.target.closest&&e.target.closest('.sp-bar button'))e.preventDefault();},true);
  document.addEventListener('click',async e=>{const b=e.target.closest&&e.target.closest('.sp-bar button');if(!b)return;e.preventDefault();e.stopPropagation();const bar=b.closest('.sp-bar'),el=bar._field;if(!el)return;
    if(b.dataset.spTo){spReplace(el,b.dataset.spWord,b.dataset.spTo);}
    else if(b.dataset.spIgn){spIgnored.add(b.dataset.spIgn.toLowerCase());}
    else if(b.dataset.spAdd){const w=b.dataset.spAdd;spNames?.add(w.toLowerCase());const r=await MockAPI.addSpellWord(w);if(r&&r.ok===false)feedback(r.error||'Not added.');else feedback(`"${w}" added to the dictionary.`);}
    spRun(el);},true);

  /* ---------- Formatted text editor behaviour ---------- */
  const rtSync=ed=>{const h=ed.closest('.rt-wrap')?.querySelector('input[type=hidden]');if(!h)return;const c=richClean(ed.innerHTML);
    // No formatting used: keep it as plain text (line breaks), like descriptions written before.
    h.value=/<(ul|ol|b|i|u)>/.test(c)?c:richText(c);ed.classList.toggle('empty',!ed.textContent.trim()&&!ed.querySelector('li'));};
  const rtInList=()=>{const s=getSelection();let n=s&&s.anchorNode;while(n&&n.nodeType!==1)n=n.parentNode;return !!(n&&n.closest&&n.closest('.rt-edit li'));};
  const rtState=()=>{const ed=document.activeElement;if(!ed||!ed.classList||!ed.classList.contains('rt-edit'))return;ed.closest('.rt-wrap').querySelectorAll('[data-rt]').forEach(b=>{let on=false;try{on=['bold','italic','underline','insertUnorderedList','insertOrderedList'].includes(b.dataset.rt)&&document.queryCommandState(b.dataset.rt);}catch{}b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);});};
  function rtCmd(ed,cmd){ed.focus();try{document.execCommand('styleWithCSS',false,false);}catch{}
    if(cmd==='indent'&&!rtInList())cmd='insertUnorderedList';else if(cmd==='outdent'&&!rtInList())return;
    // List commands can move the cursor to the start of the line; put it back where it was (by text position).
    const pos=rtCaret(ed);document.execCommand(cmd,false,null);if(pos!=null&&/List|dent/.test(cmd))rtCaret(ed,pos);
    rtSync(ed);ed.dispatchEvent(new Event('input',{bubbles:true}));rtState();}
  function rtCaret(ed,set){const sel=getSelection();const w=document.createTreeWalker(ed,NodeFilter.SHOW_TEXT);
    if(set==null){if(!sel.rangeCount||!sel.isCollapsed||!ed.contains(sel.anchorNode))return null;let n=0,t;while((t=w.nextNode())){if(t===sel.anchorNode)return n+sel.anchorOffset;n+=t.nodeValue.length;}
      // Cursor not in a text node (an empty line): no adjustment.
      return null;}
    let n=0,t,last=null;while((t=w.nextNode())){last=t;if(n+t.nodeValue.length>=set){const r=document.createRange();r.setStart(t,set-n);r.collapse(true);sel.removeAllRanges();sel.addRange(r);return;}n+=t.nodeValue.length;}
    if(last){const r=document.createRange();r.setStart(last,last.nodeValue.length);r.collapse(true);sel.removeAllRanges();sel.addRange(r);}}
  document.addEventListener('input',e=>{const ed=e.target.closest&&e.target.closest('.rt-edit');if(ed)rtSync(ed);},true);
  document.addEventListener('mousedown',e=>{if(e.target.closest&&e.target.closest('.rt-btn'))e.preventDefault();},true);
  document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('.rt-btn');if(!b)return;e.preventDefault();rtCmd(b.closest('.rt-wrap').querySelector('.rt-edit'),b.dataset.rt);});
  document.addEventListener('keydown',e=>{const ed=e.target.closest&&e.target.closest('.rt-edit');if(!ed)return;
    if(e.key==='Tab'&&rtInList()){e.preventDefault();rtCmd(ed,e.shiftKey?'outdent':'indent');return;}
    // Typing "- " or "* " or "1. " at the start of a line starts a list.
    if(e.key===' '&&!rtInList()){const s=getSelection();if(s.rangeCount&&s.isCollapsed&&s.anchorNode.nodeType===3){const before=s.anchorNode.nodeValue.slice(0,s.anchorOffset);
      const lineStart=!s.anchorNode.previousSibling||s.anchorNode.previousSibling.nodeName==='BR';
      if(lineStart&&/^(-|\*|1\.)$/.test(before.trim())&&before.trim()===before){e.preventDefault();const r=document.createRange();r.setStart(s.anchorNode,0);r.setEnd(s.anchorNode,s.anchorOffset);s.removeAllRanges();s.addRange(r);document.execCommand('delete');rtCmd(ed,before==='1.'?'insertOrderedList':'insertUnorderedList');}}}});
  document.addEventListener('paste',e=>{const ed=e.target.closest&&e.target.closest('.rt-edit');if(!ed)return;e.preventDefault();const d=e.clipboardData;const html=d.getData('text/html');
    if(html)document.execCommand('insertHTML',false,richClean(html.replace(/<!--[\s\S]*?-->/g,'')));else document.execCommand('insertText',false,d.getData('text/plain'));rtSync(ed);});
  document.addEventListener('selectionchange',rtState);
  /* Highlight the line the text cursor is on, so the typing position is easy to find. */
  function rtLine(){document.querySelectorAll('.rt-line.on').forEach(x=>{if(!x.closest('.rt-body').contains(document.activeElement))x.classList.remove('on');});
    const ed=document.activeElement;if(!ed||!ed.classList||!ed.classList.contains('rt-edit'))return;const band=ed.parentElement.querySelector('.rt-line');if(!band)return;
    const sel=getSelection();if(!sel.rangeCount||!ed.contains(sel.anchorNode)){band.classList.remove('on');return;}
    const r=sel.getRangeAt(0).cloneRange();r.collapse(!sel.isCollapsed?false:true);let box=r.getClientRects()[0];
    if(!box||!box.height){const n=sel.anchorNode.nodeType===1?sel.anchorNode:sel.anchorNode.parentElement;const kid=n.childNodes[sel.anchorOffset];box=(kid&&kid.nodeType===1&&kid.getBoundingClientRect().height?kid:n).getBoundingClientRect();
      if(box.height>40){const lh=parseFloat(getComputedStyle(ed).lineHeight)||22;box={top:box.top,height:lh};}}
    const host=ed.parentElement.getBoundingClientRect();band.style.top=(box.top-host.top-2)+'px';band.style.height=(box.height+4)+'px';band.classList.add('on');}
  document.addEventListener('selectionchange',rtLine);document.addEventListener('input',e=>{if(e.target.closest&&e.target.closest('.rt-edit'))requestAnimationFrame(rtLine);});
  document.addEventListener('scroll',e=>{if(e.target.classList&&e.target.classList.contains('rt-edit'))rtLine();},true);
  document.addEventListener('focusout',e=>{if(e.target.classList&&e.target.classList.contains('rt-edit'))setTimeout(rtLine,0);});

  /* ---------- Backups ----------
     Backup now (a download, and a copy in storage when it is connected), the daily copies, and restoring a table
     or chosen records from any backup after comparing it with what is in the database now. */
  const BK=()=>A.bk||(A.bk={list:null,file:null,table:'',cur:null,show:'deleted',q:'',sel:new Set(),busy:'',msg:''});
  const bkWhen=iso=>iso?new Date(iso).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'';
  const bkSize=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
  const bkKey=(t,r)=>t.key.map(k=>String(r[k]??'')).join(' · ');
  const bkSame=(a,b)=>String(a??'')===String(b??'');
  const bkLabel=r=>{const n=[r.first_name,r.middle_name,r.last_name].filter(Boolean).join(' ');return String(n||r.name||r.task||r.title||r.address||r.email||r.label||r.action||r.listing_key||r.key||'').replace(/\s+/g,' ').slice(0,80);};
  async function bkLoadList(){const b=BK();const res=await MockAPI.backupList();b.list=res&&res.ok!==false?res:{configured:false,items:[],error:res&&res.error};paintAdm();}
  function bkDiff(){const b=BK();if(!b.file||!b.table||!b.cur)return null;const t=b.file.tables[b.table],now=b.cur.tables[b.table]||{rows:[],key:t.key,columns:t.columns};
    const cur=new Map(now.rows.map(r=>[bkKey(t,r),r])),old=new Map(t.rows.map(r=>[bkKey(t,r),r]));const out={deleted:[],changed:[],added:[],same:0};
    for(const [k,r] of old){const c=cur.get(k);if(!c)out.deleted.push({k,r});else{const cols=t.columns.filter(x=>!/^(updated_at|last_seen|last_activity)$/.test(x)&&!bkSame(r[x],c[x]));if(cols.length)out.changed.push({k,r,c,cols});else out.same++;}}
    for(const [k,c] of cur)if(!old.has(k))out.added.push({k,c});return out;}
  function admBackups(){const b=BK();if(!b.list){bkLoadList();}const L=b.list||{},items=L.items||[];
    const steps=`<ol class="bk-steps"><li>Sign in to <b>dash.cloudflare.com</b> and open <b>R2 Object Storage</b> (first time: accept the R2 terms; the free allowance is 10 GB).</li><li>Click <b>Create bucket</b>, name it <code>cherish-realty-backups</code>, and create it. Make a second one named <code>cherish-realty-qa-backups</code> for the QA site.</li><li>Tell me when they exist. I connect them to the site; the first daily copy is saved the next morning, and you can save one right away from here.</li></ol>`;
    const diff=bkDiff(),t=b.file&&b.table?b.file.tables[b.table]:null;
    const list=diff?(b.show==='deleted'?diff.deleted:b.show==='changed'?diff.changed:diff.added):[];
    const q=b.q.toLowerCase(),shown=list.filter(x=>!q||(x.k+' '+bkLabel(x.r||x.c)).toLowerCase().includes(q)).slice(0,300);
    const restorable=b.show!=='added';
    return `<div class="adm-head"><div><span class="studio-eyebrow">Settings</span><h2>Backups</h2></div></div>
      <section class="crm-panel bk-panel"><header><h3>Back up</h3></header>
        <p>A backup is a copy of every table (contacts, tasks, notes, closed homes and loans, payments, listings data, settings and the rest). Sign-in sessions and the Gmail connection are left out; they come back by signing in and reconnecting Gmail. The file has your clients' personal details, so keep downloaded copies somewhere safe.</p>
        <div class="bk-acts"><a class="adm-mini" href="/api/backup?label=${encodeURIComponent('Backup now')}" download data-bk-dl="1">Backup now (download)</a>
        ${L.configured?`<button type="button" class="adm-mini ghost" data-action="bk-save">Save a copy to storage</button>`:''}</div>
        ${L.configured?`<p class="bk-status ok">Daily backups are on: a full copy is saved every morning at 6 AM Pacific and kept for 90 days.${L.last?` Last copy: ${esc(bkWhen(L.last.at))}${L.last.ok===false?` <b class="bk-bad">failed: ${esc(L.last.error||'')}</b>`:` (${esc(L.last.label||'')}, ${(L.last.rows||0).toLocaleString()} records)`}.`:''}</p>`
          :b.list?`<div class="bk-status warn"><b>Daily backups are off</b> until a storage bucket is connected. "Backup now" still works. To turn them on:${steps}</div>`:'<p class="adm-muted">Checking backup storage…</p>'}
        ${b.msg?`<p class="bk-msg" role="status">${esc(b.msg)}</p>`:''}</section>
      ${items.length?`<section class="crm-panel bk-panel"><header><h3>Saved backups</h3><span class="adm-muted">${items.length} cop${items.length===1?'y':'ies'}, newest first</span></header>
        <div class="adm-table-wrap"><table class="adm-table" data-noenh="1"><thead><tr><th>Saved</th><th>What</th><th>By</th><th>Records</th><th>Size</th><th></th></tr></thead><tbody>
        ${items.slice(0,200).map(x=>`<tr><td>${esc(bkWhen(x.uploaded))}</td><td>${esc(x.label||x.key)}</td><td>${esc(x.by||'')}</td><td>${(x.rows||0).toLocaleString()}</td><td>${bkSize(x.size)}</td>
          <td class="bk-row-acts"><a class="adm-link" href="/api/backup/file?dl=1&key=${encodeURIComponent(x.key)}" download>Download</a><button type="button" class="adm-link" data-action="bk-open" data-key="${esc(x.key)}">Open to restore</button></td></tr>`).join('')}</tbody></table></div></section>`:''}
      <section class="crm-panel bk-panel"><header><h3>Restore from a backup</h3></header>
        <p>Open a backup (a downloaded file or a saved copy above), pick a table, and compare it with what is there now. Put back single records (a deleted one comes back, a changed one goes back to how it was), or the whole table. Nothing else in the database changes, and what is replaced is kept in the audit log.</p>
        <label class="adm-mini ghost bk-file">Open a backup file…<input type="file" accept=".json,.gz,application/json" data-bk-file hidden></label>
        ${b.busy?`<p class="bk-msg" role="status">${esc(b.busy)}</p>`:''}
        ${b.file?`<div class="bk-open"><p><b>${esc(b.file.label||'Backup')}</b> · taken ${esc(bkWhen(b.file.createdAt))}${b.file.createdBy?` by ${esc(b.file.createdBy)}`:''}${b.file.__name?` · ${esc(b.file.__name)}`:''} <button type="button" class="adm-link" data-action="bk-close">Close</button></p>
          <label>Table <select data-bk-table><option value="">Pick a table…</option>${Object.entries(b.file.tables).map(([n,v])=>`<option value="${esc(n)}" ${b.table===n?'selected':''}>${esc(n)} (${v.count.toLocaleString()} records)</option>`).join('')}</select></label>
          ${t&&!b.cur?'<p class="adm-muted">Reading what is there now…</p>':''}
          ${diff?`<div class="bk-sum">${[['deleted','Deleted since the backup',diff.deleted.length],['changed','Changed since the backup',diff.changed.length],['added','Added since the backup',diff.added.length]].map(([k,l,n])=>`<button type="button" class="crm-kpi ${b.show===k?'on':''}" data-action="bk-show" data-show="${k}"><span>${l}</span><b>${n.toLocaleString()}</b></button>`).join('')}<div class="crm-kpi"><span>Unchanged</span><b>${diff.same.toLocaleString()}</b></div></div>
            <div class="bk-tools"><input type="search" placeholder="Search ${esc(b.table)}…" value="${esc(b.q)}" data-bk-q>${restorable&&shown.length?`<button type="button" class="adm-link" data-action="bk-all">${shown.every(x=>b.sel.has(x.k))?'Clear selection':'Select all shown'}</button>`:''}
              ${restorable?`<button type="button" class="adm-mini" data-action="bk-restore" ${b.sel.size?'':'disabled'}>Restore ${b.sel.size} selected record${b.sel.size===1?'':'s'}</button>`:''}
              <button type="button" class="adm-mini danger ghost" data-action="bk-restore-table">Restore the whole table</button></div>
            ${b.show==='added'?'<p class="adm-muted">These were added after the backup. Restoring single records leaves them alone; restoring the whole table removes them.</p>':''}
            <div class="adm-table-wrap"><table class="adm-table bk-table" data-noenh="1"><thead><tr>${restorable?'<th></th>':''}<th>${esc(t.key.join(' + '))}</th><th>Record</th><th>${b.show==='changed'?'What changed (backup → now)':b.show==='deleted'?'In the backup':'Now'}</th></tr></thead><tbody>
            ${shown.map(x=>`<tr>${restorable?`<td><input type="checkbox" data-bk-sel="${esc(x.k)}" ${b.sel.has(x.k)?'checked':''} aria-label="Select ${esc(x.k)}"></td>`:''}<td>${esc(x.k)}</td><td>${esc(bkLabel(x.r||x.c))}</td>
              <td class="bk-what">${x.cols?x.cols.slice(0,5).map(c=>`<span><b>${esc(c)}</b>: ${esc(String(x.r[c]??'—').slice(0,60))} → ${esc(String(x.c[c]??'—').slice(0,60))}</span>`).join('')+(x.cols.length>5?`<span>+${x.cols.length-5} more</span>`:''):esc(Object.entries(x.r||x.c).filter(([k,v])=>v!=null&&v!==''&&!t.key.includes(k)).slice(0,4).map(([k,v])=>k+': '+String(v).slice(0,40)).join(' · '))}</td></tr>`).join('')||`<tr><td colspan="4" class="adm-muted">Nothing here.</td></tr>`}</tbody></table></div>
            ${list.length>shown.length?`<p class="adm-muted">Showing ${shown.length} of ${list.length.toLocaleString()}. Search to narrow it down.</p>`:''}`:''}</div>`:''}
      </section>`;}
  async function bkUseFile(data,name){const b=BK();if(!data||typeof data!=='object'||!data.tables||data.app!=='sos-realty'){b.busy='';b.msg='That file is not a backup from this website.';paintAdm();return;}
    data.__name=name||'';Object.assign(b,{file:data,table:'',cur:null,sel:new Set(),q:'',show:'deleted',busy:'',msg:''});paintAdm();}
  async function bkPickTable(n){const b=BK();Object.assign(b,{table:n,cur:null,sel:new Set(),q:''});paintAdm();if(!n)return;
    b.cur=await MockAPI.backupTable(n);const d=bkDiff();b.show=d&&!d.deleted.length&&d.changed.length?'changed':'deleted';paintAdm();}
  async function bkDo(action,t){const b=BK();
    if(action==='bk-save'){b.msg='Saving a copy…';paintAdm();const res=await MockAPI.backupSave('Saved from the Backups page');b.msg=res&&res.ok?`Saved: ${(res.rows||0).toLocaleString()} records.`:(res&&res.error)||'Not saved.';await bkLoadList();return true;}
    if(action==='bk-open'){b.busy='Opening the backup…';paintAdm();try{const r=await fetch('/api/backup/file?key='+encodeURIComponent(t.dataset.key),{credentials:'include'});await bkUseFile(await r.json(),t.dataset.key);}catch(e){b.busy='';b.msg='Could not open that backup.';paintAdm();}return true;}
    if(action==='bk-close'){Object.assign(b,{file:null,table:'',cur:null,sel:new Set()});paintAdm();return true;}
    if(action==='bk-show'){b.show=t.dataset.show;b.sel=new Set();paintAdm();return true;}
    if(action==='bk-all'){const d=bkDiff(),list=(b.show==='deleted'?d.deleted:d.changed).filter(x=>!b.q||(x.k+' '+bkLabel(x.r)).toLowerCase().includes(b.q.toLowerCase())).slice(0,300);
      if(list.every(x=>b.sel.has(x.k)))list.forEach(x=>b.sel.delete(x.k));else list.forEach(x=>b.sel.add(x.k));paintAdm();return true;}
    if(action==='bk-restore'||action==='bk-restore-table'){const tb=b.file.tables[b.table],whole=action==='bk-restore-table';
      const rows=whole?tb.rows:tb.rows.filter(r=>b.sel.has(bkKey(tb,r)));if(!rows.length&&!whole)return true;
      if(whole){const typed=prompt(`Restore the whole "${b.table}" table to how it was on ${bkWhen(b.file.createdAt)}?\n\nEverything in it now is replaced by the ${tb.count.toLocaleString()} records in the backup; records added since then are removed.${b.list&&b.list.configured?' A full copy of the database is saved first.':' A backup of the database is downloaded first.'}\n\nType the table name (${b.table}) to go ahead.`);if((typed||'').trim()!==b.table)return true;
        if(!(b.list&&b.list.configured)){bkDownload('Before restoring '+b.table);await new Promise(r=>setTimeout(r,2500));}}
      else if(!confirm(`Put back ${rows.length} record${rows.length===1?'':'s'} in "${b.table}" as they were on ${bkWhen(b.file.createdAt)}? What is there now for them is kept in the audit log.`))return true;
      b.busy=`Restoring ${rows.length.toLocaleString()} record${rows.length===1?'':'s'}…`;paintAdm();
      const res=await MockAPI.backupRestore(b.table,rows,whole?'table':'records',`${b.file.label||'Backup'} ${b.file.createdAt}`);b.busy='';
      b.msg=res&&res.ok?`Restored ${res.restored.toLocaleString()} record${res.restored===1?'':'s'} in ${b.table}.${res.snapshot?' A copy from just before was saved.':''}`:(res&&res.error)||'The restore did not go through.';feedback(b.msg);
      b.sel=new Set();b.cur=await MockAPI.backupTable(b.table);if(b.list&&b.list.configured)await bkLoadList();else paintAdm();return true;}
    return false;}
  /* Download a full backup now (used before big changes when backup storage is not connected). */
  function bkDownload(label){const a=document.createElement('a');a.href='/api/backup?label='+encodeURIComponent(label);a.download='';document.body.appendChild(a);a.click();a.remove();}
  document.addEventListener('change',async e=>{const el=e.target;if(!el.closest)return;
    if(el.matches('[data-bk-file]')){const f=el.files&&el.files[0];if(!f)return;const b=BK();b.busy='Reading '+f.name+'…';paintAdm();
      try{let text;if(/\.gz$/i.test(f.name)){text=await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text();}else text=await f.text();await bkUseFile(JSON.parse(text),f.name);}
      catch(err){b.busy='';b.msg='That file could not be read as a backup.';paintAdm();}return;}
    if(el.matches('[data-bk-table]')){bkPickTable(el.value);return;}
    if(el.matches('[data-bk-sel]')){const b=BK();el.checked?b.sel.add(el.dataset.bkSel):b.sel.delete(el.dataset.bkSel);paintAdm();}});
  document.addEventListener('input',e=>{const el=e.target;if(!el.matches||!el.matches('[data-bk-q]'))return;BK().q=el.value;clearTimeout(bkDownload.t);bkDownload.t=setTimeout(()=>{const pos=el.selectionStart;paintAdm();const n=document.querySelector('[data-bk-q]');if(n){n.focus();try{n.setSelectionRange(pos,pos);}catch{}}},250);});

  /* ---------- Possible duplicates ----------
     Contacts with the same first word of the first name and last word of the last name. Groups marked
     "Not a duplicate" stay hidden until another contact with that name appears. */
  const crmWords=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/[^a-z ]/g,' ').trim().split(/\s+/).filter(Boolean);
  const crmNameKey=l=>{const f=crmWords(l.firstName),la=crmWords(l.lastName);return f.length&&la.length?f[0]+'|'+la[la.length-1]:'';};
  const crmEdit=(a,b)=>{if(Math.abs(a.length-b.length)>2)return 9;const d=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){let p=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const t=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]===b[j-1]?0:1));p=t;}}return d[b.length];};
  const crmLeadNum=id=>/^L-\d+$/.test(id)?+id.slice(2):1e9;
  let crmDupCache=null;
  function crmDupGroups(){const leads=crmAll(),loans=MockAPI.getClosedLoans(),homes=MockAPI.getClosed(),tasks=MockAPI.getTasks(),nd=MockAPI.getNotDuplicates();
    if(crmDupCache&&crmDupCache.src[0]===leads&&crmDupCache.src[1]===loans&&crmDupCache.src[2]===homes&&crmDupCache.src[3]===nd&&crmDupCache.src[4]===tasks)return crmDupCache.out;
    const g={};leads.filter(l=>!l.archived).forEach(l=>{const k=crmNameKey(l);if(k)(g[k]=g[k]||[]).push(l);});const skip=new Set(nd);
    const out=Object.values(g).filter(v=>v.length>1).map(v=>{
      const recs=v.map(l=>({l,loans:loans.filter(r=>r.leadId===l.id).map(r=>r.id),homes:homes.filter(r=>r.leadId===l.id).map(r=>r.id),tasks:tasks.filter(t=>t.leadId===l.id).length,
        mid:(()=>{const w=crmWords([l.firstName,l.middleName,l.lastName].join(' ')).filter(x=>x!=='and');return w.slice(1,-1).filter(x=>x!==w[w.length-1]);})()}));
      // Suggested keeper: has an email or phone, then the oldest ID.
      recs.sort((a,b)=>(!!(b.l.email||b.l.phone))-(!!(a.l.email||a.l.phone))||crmLeadNum(a.l.id)-crmLeadNum(b.l.id));
      const why=[];const mids=recs.map(r=>r.mid).filter(m=>m.length);
      for(let i=0;i<mids.length;i++)for(let j=i+1;j<mids.length;j++)if(!mids[i].some(a=>mids[j].some(b=>crmEdit(a,b)<=2))&&!why.length)why.push('Middle names differ');
      const em=recs.map(r=>String(r.l.email||'').toLowerCase()).filter(Boolean),ph=recs.map(r=>String(r.l.phone||'').replace(/\D/g,'').slice(-10)).filter(Boolean);
      if(new Set(em).size>1&&new Set(ph).size>1)why.push('Different email and phone');
      const ids=v.map(l=>l.id).sort();return {key:ids.join(','),ids,recs,why,name:[recs[0].l.firstName,recs[0].l.lastName].join(' ')};
    }).filter(x=>!skip.has(x.key)).sort((a,b)=>(a.why.length-b.why.length)||a.name.localeCompare(b.name));
    crmDupCache={src:[leads,loans,homes,nd,tasks],out};return out;}
  function crmDups(){const gs=crmDupGroups(),ok=gs.filter(x=>!x.why.length),C2=C.dup||(C.dup={keep:{},busy:null});
    const rec=(x,r)=>{const l=r.l,keep=(C2.keep[x.key]||x.recs[0].l.id)===l.id;
      return `<tr class="${keep?'keep':''}"><td><label class="crm-dup-keep"><input type="radio" name="keep-${esc(x.key)}" data-dup-keep="${esc(x.key)}" value="${esc(l.id)}" ${keep?'checked':''}> ${keep?'<b>Keep</b>':'Merge in'}</label></td>
        <td><button type="button" class="crm-name" data-action="crm-open" data-id="${esc(l.id)}">${esc(l.id)}</button></td><td>${esc([l.firstName,l.middleName,l.lastName].filter(Boolean).join(' ').replace(/\s+/g,' '))}</td>
        <td>${l.email?esc(l.email):'<span class="adm-muted">—</span>'}</td><td>${l.phone?esc(l.phone):'<span class="adm-muted">—</span>'}</td><td>${esc(l.status)}</td><td>${l.contactType==='Client'?'<span class="crm-reg crm-client">Client</span>':'Lead'}</td>
        <td>${[...r.loans,...r.homes].map(esc).join(', ')||'<span class="adm-muted">—</span>'}</td><td>${r.tasks||'<span class="adm-muted">0</span>'}</td><td>${esc(String(l.source||'—').replace(/-/g,' '))}</td><td>${esc(crmDate(l.submittedAt))}</td></tr>`;};
    return `<section class="crm-panel crm-dups-head"><header><h3>Possible duplicates</h3><span class="adm-muted">${gs.length} group${gs.length===1?'':'s'} with the same first and last name</span></header>
      <p>Merging keeps one contact (its ID does not change) and moves the closed homes and loans, tasks, notes, refi tracking and spouse links from the others onto it. Blank details are filled from the others; a different email or phone is saved as a note. Then the other contacts are deleted. A contact that ends up with a closing becomes a Client.</p>
      ${C2.busy?`<p class="crm-dup-busy" role="status">${esc(C2.busy)}</p>`:ok.length?`<button type="button" class="adm-mini" data-action="crm-dup-all">Merge all ${ok.length} suggested group${ok.length===1?'':'s'}</button> <span class="adm-muted">${gs.length-ok.length?`${gs.length-ok.length} flagged group${gs.length-ok.length===1?' is':'s are'} left for you to check one at a time.`:''}</span>`:''}
      ${C2.result?`<p class="crm-dup-done">${esc(C2.result)}</p>`:''}</section>
      ${gs.map(x=>`<section class="crm-panel crm-dup ${x.why.length?'flag':''}"><header><h3>${esc(x.name)}</h3><span class="adm-muted">${x.recs.length} contacts</span>${x.why.map(w=>`<span class="crm-dup-why">${esc(w)}: check before merging</span>`).join('')}
        <span class="crm-dup-acts"><button type="button" class="adm-mini" data-action="crm-dup-merge" data-key="${esc(x.key)}" ${C2.busy?'disabled':''}>Merge into ${esc(C2.keep[x.key]||x.recs[0].l.id)}</button><button type="button" class="adm-mini ghost" data-action="crm-dup-not" data-key="${esc(x.key)}" ${C2.busy?'disabled':''}>Not a duplicate</button></span></header>
        <div class="adm-table-wrap"><table class="adm-table crm-dup-table" data-noenh="1"><thead><tr><th></th><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Stage</th><th>Lead / Client</th><th>Closings</th><th>Tasks</th><th>Source</th><th>Added</th></tr></thead><tbody>${x.recs.map(r=>rec(x,r)).join('')}</tbody></table></div></section>`).join('')||'<p class="crm-empty">No possible duplicates. Every contact has a different first and last name.</p>'}
      ${MockAPI.getNotDuplicates().length?`<p class="adm-foot">${MockAPI.getNotDuplicates().length} group${MockAPI.getNotDuplicates().length===1?' is':'s are'} marked Not a duplicate. <button type="button" class="adm-link" data-action="crm-dup-unhide">Show them again</button></p>`:''}`;}
  async function crmDupMerge(x,opts){const keep=(C.dup.keep[x.key]||x.recs[0].l.id),remove=x.ids.filter(id=>id!==keep);return MockAPI.mergeLeads(keep,remove,opts);}

  /* ---------- Contacts list: insights ----------
     Counted over the contacts the other filters show; click one to narrow the list to it, click again to undo. */
  const CRM_INSIGHTS=[
    ['new7','New this week','received in the last 7 days'],
    ['uncontacted','Not contacted','still in the New stage','warn'],
    ['overdue','Follow-up overdue','follow-up date has passed','late'],
    ['nofollow','No follow-up set','open, with no follow-up date','warn'],
    ['quiet','Gone quiet','open, no activity in 30+ days'],
    ['notask','No open task','open, nothing scheduled'],
    ['hot','Hot','score 50 or more'],
    ['escrow','In escrow','under contract'],
    ['clients','Clients','closed home or loan'],
    ['unassigned','Unassigned','no owner'],
    ['nocontact','Missing phone or email','one or both missing','warn']];
  function crmInsightMatch(k,l){const t=crmToday(),open=crmOpenLead(l);
    switch(k){
      case 'new7':return Date.parse(l.submittedAt)>=Date.now()-7*86400000;
      case 'uncontacted':return l.status==='New'&&!l.archived;
      case 'overdue':return open&&!!l.nextFollowUp&&l.nextFollowUp<t;
      case 'nofollow':return open&&l.contactType!=='Client'&&!l.nextFollowUp;
      case 'quiet':{const at=Date.parse(l.lastActivity||l.submittedAt||'');return open&&(!at||at<Date.now()-30*86400000);}
      case 'notask':return open&&!crmOpenTaskLeads().has(l.id);
      case 'hot':return l.heat==='Hot'&&open;
      case 'escrow':return crmInEscrow(l);
      case 'clients':return l.contactType==='Client';
      case 'unassigned':return !l.assignedTo;
      case 'nocontact':return !String(l.phone||'').trim()||!String(l.email||'').trim();}
    return true;}
  let crmTaskLeadCache=null;
  const crmOpenTaskLeads=()=>{const ts=MockAPI.getTasks();if(crmTaskLeadCache&&crmTaskLeadCache.src===ts)return crmTaskLeadCache.set;
    const set=new Set(ts.filter(x=>x.leadId&&x.status!=='Done').map(x=>String(x.leadId)));crmTaskLeadCache={src:ts,set};return set;};
  function crmInsights(){const base=crmFiltered(true);if(!crmAll().length)return '';
    const stages=MockAPI.LEAD_STATUSES.map(s=>[s,base.filter(l=>l.status===s).length]).filter(x=>x[1]),n=base.length||1;
    const scored=base.filter(l=>l.score!=null),avg=scored.length?Math.round(scored.reduce((a,l)=>a+(+l.score||0),0)/scored.length):0;
    const types={};base.forEach(l=>{const k=l.type||'Not set';types[k]=(types[k]||0)+1;});
    const box=([k,label,note,warn])=>{const c=base.filter(l=>crmInsightMatch(k,l)).length,on=A.crmIns===k;
      return `<button type="button" class="crm-kpi crm-ins ${on?'on':''} ${c&&warn?warn:''} ${c?'':'zero'}" data-action="crm-insight" data-ins="${k}" aria-pressed="${on}" title="${on?'Show all again':'Show only these'}"><span>${label}</span><b>${c}</b><small>${note}${c&&base.length?` · ${Math.round(c/base.length*100)}%`:''}</small></button>`;};
    return `<section class="crm-insights" aria-label="Contact insights"><header><h3>Insights</h3><span class="adm-muted">${base.length} contact${base.length===1?'':'s'} in view${avg?` · average score ${avg}`:''} · ${Object.entries(types).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${esc(k)} ${v}`).join(' · ')}</span>
        <button type="button" class="adm-link" data-action="crm-insight-toggle">${A.crmInsHide?'Show':'Hide'}</button></header>
      ${A.crmInsHide?'':`<div class="crm-kpis crm-ins-grid">${CRM_INSIGHTS.map(box).join('')}</div>
      ${stages.length?`<div class="crm-stagebar" role="group" aria-label="Contacts by stage">${stages.map(([s,c])=>`<button type="button" data-action="crm-stagebar" data-stage="${esc(s)}" class="${A.crmStage===s?'on':''}" style="flex:${c};background:${CRM_ST[s]||'#c9a24e'}" title="${esc(s)}: ${c} (${Math.round(c/n*100)}%)"><span>${esc(s)} ${c}</span></button>`).join('')}</div>`:''}`}</section>`;}

  /* ---------- Lead list ---------- */
  function crmList(){const all=crmAll(),ls=crmFiltered(),uniq=k=>[...new Set(all.map(k).flat().filter(Boolean))].sort(),sel=C.sel;
    const o=(name,label,list,fmt=x=>x)=>`<select name="${name}" aria-label="${label}"><option value="">${label}</option>${list.map(v=>`<option value="${esc(v)}" ${A[name]===v?'selected':''}>${esc(fmt(v))}</option>`).join('')}${name==='crmStage'?'':BLANK_OPT(A[name])}</select>`;
    const allPicked=ls.length&&ls.every(l=>sel.has(l.id));
    return `<form class="adm-filters crm-filters ${A.cmFilters?'tm-fopen':''}" id="admLeadFilters"><label class="adm-search"><input name="crmQ" value="${esc(A.crmQ)}" placeholder="Search name, email, phone, tag…" aria-label="Search contacts"></label><button type="button" class="tm-ftoggle" data-action="tm-cfilters" aria-expanded="${!!A.cmFilters}">${A.cmFilters?'Hide filters':'Filters'}${[A.crmStage,A.crmType,A.crmTxn,A.crmHeat,A.crmSrc,A.crmTag,A.crmOwner,A.crmKind].filter(Boolean).length?' · '+[A.crmStage,A.crmType,A.crmTxn,A.crmHeat,A.crmSrc,A.crmTag,A.crmOwner,A.crmKind].filter(Boolean).length:''}</button>
        ${o('crmStage','Any stage',MockAPI.LEAD_STATUSES)}${o('crmType','Any type',MockAPI.LEAD_TYPES)}<select name="crmTxn" aria-label="Transaction type"><option value="">Any transaction</option>${MockAPI.TRANSACTION_TYPES.map(v=>`<option ${A.crmTxn===v?'selected':''}>${esc(v)}</option>`).join('')}<option value="none" ${A.crmTxn==='none'?'selected':''}>(Blank)</option></select>${o('crmHeat','Any score',['Hot','Warm','Cold'])}${o('crmSrc','Any source',uniq(l=>l.source),v=>v.replace(/-/g,' '))}${o('crmTag','Any tag',uniq(l=>l.tags||[]))}
        <select name="crmOwner" aria-label="Assigned to"><option value="">Anyone</option><option value="none" ${A.crmOwner==='none'?'selected':''}>(Blank) Unassigned</option>${crmOwners().map(v=>`<option ${A.crmOwner===v?'selected':''}>${esc(v)}</option>`).join('')}</select>
        <select name="crmKind" aria-label="Leads or clients"><option value="">Leads &amp; clients</option><option value="Lead" ${A.crmKind==='Lead'?'selected':''}>Leads only</option><option value="Client" ${A.crmKind==='Client'?'selected':''}>Clients only</option><option value="Escrow" ${A.crmKind==='Escrow'?'selected':''}>In escrow only</option><option value="Refi" ${A.crmKind==='Refi'?'selected':''}>Refi: Hot or Warm</option></select>
        <select name="crmShow" aria-label="Show"><option value="active" ${A.crmShow==='active'?'selected':''}>Active contacts</option><option value="archived" ${A.crmShow==='archived'?'selected':''}>Archived</option><option value="all" ${A.crmShow==='all'?'selected':''}>All contacts</option></select>
        <select name="crmSort" aria-label="Sort"><option value="activity" ${A.crmSort==='activity'?'selected':''}>Recent activity</option><option value="newest" ${A.crmSort==='newest'?'selected':''}>Newest</option><option value="score" ${A.crmSort==='score'?'selected':''}>Highest score</option><option value="follow" ${A.crmSort==='follow'?'selected':''}>Follow-up date</option><option value="name" ${A.crmSort==='name'?'selected':''}>Name</option></select>
        <button type="button" class="crm-star-filter ${C.star?'on':''}" data-action="crm-star-filter" aria-pressed="${C.star}" title="Starred only">★</button>
        ${[A.crmQ,A.crmIns,A.crmKind,A.crmStage,A.crmType,A.crmTxn,A.crmHeat,A.crmSrc,A.crmTag,A.crmOwner].some(Boolean)||C.star||A.crmShow!=='active'?'<button type="button" class="adm-link" data-action="crm-clear">Clear filters</button>':''}</form>
      ${sel.size?`<div class="crm-bulk" role="region" aria-label="Bulk actions"><b>${sel.size} selected</b>
        <select data-crm-bulk="status" aria-label="Move selected to stage"><option value="">Move to stage…</option>${MockAPI.LEAD_STATUSES.map(s=>`<option>${s}</option>`).join('')}</select>
        <select data-crm-bulk="transactionType" aria-label="Set transaction type for selected"><option value="">Transaction type…</option>${MockAPI.TRANSACTION_TYPES.map(s=>`<option>${esc(s)}</option>`).join('')}<option value="__none">Clear (blank)</option></select><select data-crm-bulk="assignedTo" aria-label="Assign selected"><option value="">Assign to…</option>${crmOwners().map(s=>`<option>${esc(s)}</option>`).join('')}<option value="__none">Unassign</option></select>
        <button type="button" class="adm-mini ghost" data-action="crm-bulk-task">Add task</button><button type="button" class="adm-mini ghost" data-action="crm-bulk-tag">Add tag</button><button type="button" class="adm-mini ghost" data-action="crm-bulk-archive" data-on="${A.crmShow==='archived'?'0':'1'}">${A.crmShow==='archived'?'Restore':'Archive'}</button><button type="button" class="adm-link" data-action="crm-bulk-clear">Clear selection</button></div>`:''}
      ${crmInsights()}<p class="crm-count-top">${ls.length} of ${all.length} contacts${ls.length<all.length?' match these filters':''}${A.crmIns?` · <b>${esc(CRM_INSIGHTS.find(x=>x[0]===A.crmIns)?.[1]||'')}</b> <button type="button" class="adm-link" data-action="crm-insight" data-ins="${esc(A.crmIns)}">Show all</button>`:''}</p>${isPhone()?crmCards(ls,all):`<div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table crm-table"><thead><tr><th class="crm-check"><input type="checkbox" data-crm-all ${allPicked?'checked':''} aria-label="Select all shown contacts"></th><th>Contact ID</th><th>First name</th><th>Middle name</th><th>Last name</th><th>Spouse</th><th>Contact</th><th>Type</th><th>Transaction</th><th>Credit score</th><th>Referred by</th><th>Stage</th><th>Score</th><th>Source</th><th>Last activity</th><th>Next follow-up</th><th>Tags</th></tr></thead><tbody>
      ${ls.map(l=>`<tr class="${sel.has(l.id)?'picked':''}"><td class="crm-check"><input type="checkbox" data-crm-sel="${esc(l.id)}" ${sel.has(l.id)?'checked':''} aria-label="Select ${esc(l.name||l.email)}"></td>
        <td class="crm-lid" data-sort="${esc(/^L-\d+$/.test(l.id)?String(+l.id.slice(2)).padStart(8,'0'):l.id)}">${esc(l.id)}</td>
        <td data-sort="${esc(String(l.firstName||'').toLowerCase())}"><div class="crm-lead-cell"><button type="button" class="crm-star ${l.starred?'on':''}" data-action="crm-star" data-id="${esc(l.id)}" aria-pressed="${l.starred}" aria-label="${l.starred?'Unstar':'Star'} ${esc(l.name||l.email)}">★</button><button type="button" class="crm-name" data-action="crm-open" data-id="${esc(l.id)}"><b>${esc(l.firstName||(l.lastName?'—':'Unnamed contact'))}</b></button></div></td>
        <td>${l.middleName?esc(l.middleName):'<span class="adm-muted">—</span>'}</td><td data-sort="${esc(String(l.lastName||'').toLowerCase())}"><button type="button" class="crm-name" data-action="crm-open" data-id="${esc(l.id)}" tabindex="-1"><b>${esc(l.lastName||'')}</b></button></td><td data-sort="${esc(String(crmSpouse(l)?crmLeadLabel(crmSpouse(l)):'').toLowerCase())}">${crmSpouse(l)?`<button type="button" class="crm-name crm-spouse" data-action="crm-open" data-id="${esc(l.spouseId)}" title="Open ${esc(crmLeadLabel(crmSpouse(l)))}">${esc(crmLeadLabel(crmSpouse(l)))}</button>`:'<span class="adm-muted">—</span>'}</td>
        <td><div class="crm-contact-cell"><span>${esc(l.email||'')}${l.phone?`<small>${esc(l.phone)}</small>`:''}</span>${crmClientBadge(l)}${rfLeadBadge(l)}${l.registered?'<span class="crm-reg" title="Has a website account">Account</span>':''}${l.archived?'<span class="crm-reg">Archived</span>':''}</div></td>
        <td>${esc(l.type)}</td><td data-sort="${esc(l.transactionType||'')}"><select class="crm-txn-sel ${l.transactionType?'':'empty'}" data-crm-txn="${esc(l.id)}" aria-label="Transaction type for ${esc(l.name||l.email)}"><option value="">—</option>${MockAPI.TRANSACTION_TYPES.map(t=>`<option ${t===l.transactionType?'selected':''}>${esc(t)}</option>`).join('')}</select></td><td data-sort="${l.creditScore??''}">${l.creditScore!=null?`<b>${l.creditScore}</b>${l.creditScoreDate?`<small class="adm-muted">as of ${esc(new Date(l.creditScoreDate+'T12:00:00').toLocaleDateString('en-US',{month:'short',year:'numeric'}))}</small>`:''}`:'<span class="adm-muted">—</span>'}</td><td>${l.referredBy?esc(l.referredBy):'<span class="adm-muted">—</span>'}</td><td>${crmStageSel(l)}</td><td data-sort="${l.score||0}">${crmHeat(l)}</td><td>${esc(String(l.source||'—').replace(/-/g,' '))}${l.sample?' <small class="adm-muted">sample</small>':''}</td>
        <td data-sort="${esc(l.lastActivity||'')}">${esc(crmRel(l.lastActivity))}${l.assignedTo?`<small class="adm-muted">${esc(l.assignedTo)}</small>`:''}</td><td data-sort="${esc(l.nextFollowUp||'')}">${crmDue(l)}</td><td>${crmTags(l)}</td></tr>`).join('')||`<tr><td colspan="17" class="adm-empty">${all.length?'No contacts match these filters.':'No contacts yet. They arrive from the site’s forms and sign-ups, or use Add contact.'}</td></tr>`}
      </tbody></table></div>`}<p class="adm-foot">${ls.length} of ${all.length} contacts · Score is based on site activity in the last 90 days.</p>`;}

  /* ---------- Pipeline board ---------- */
  function crmPipeline(){const ls=crmAll().filter(l=>!l.archived);
    return `<p class="adm-muted crm-hint">Drag a card to another column, or change its stage from the menu on the card.</p><div class="crm-board">${MockAPI.LEAD_STATUSES.map(s=>{const col=ls.filter(l=>l.status===s).sort((a,b)=>(b.score||0)-(a.score||0));
      return `<section class="crm-col" data-crm-col="${esc(s)}" aria-label="${esc(s)}"><header><span class="crm-dot" style="background:${CRM_ST[s]||'#c9a24e'}"></span><h3>${esc(s)}</h3><b>${col.length}</b></header><div class="crm-col-body">${col.map(l=>`<article class="crm-card" draggable="true" data-crm-card="${esc(l.id)}"><button type="button" class="crm-name" data-action="crm-open" data-id="${esc(l.id)}"><b>${l.starred?'<span class="crm-star on" aria-hidden="true">★</span> ':''}${esc(l.name||l.email||'Unnamed contact')}</b><small>${esc(l.type)}${l.transactionType?' · '+esc(l.transactionType):''} · ${esc(crmRel(l.lastActivity))}</small></button><div class="crm-card-row">${crmHeat(l)}${l.nextFollowUp?crmDue(l):''}</div>${(l.tags||[]).length?`<div class="crm-card-tags">${crmTags(l)}</div>`:''}${crmStageSel(l)}</article>`).join('')||'<p class="crm-empty">No contacts</p>'}</div></section>`;}).join('')}</div>`;}

  /* ---------- Lead page ---------- */
  function crmTimeline(d){const l=d.lead,items=[];
    const KIND={note:'Note',call:'Call',email:'Email',text:'Text',meeting:'Meeting',inquiry:'Website inquiry',status:'Update',created:'Contact created'};
    d.notes.forEach(n=>items.push({group:['inquiry','status','created'].includes(n.kind)?'system':'log',kind:n.kind,title:KIND[n.kind]||n.kind,body:n.body,meta:[n.outcome,n.by].filter(Boolean).join(' · '),at:n.at,id:['note','call','email','text','meeting'].includes(n.kind)?n.id:null}));
    items.push({group:'system',kind:'inquiry',title:'First inquiry',body:[l.home&&l.home!=='—'?'About: '+l.home:'',l.message].filter(Boolean).join('\n'),meta:String(l.source||'').replace(/-/g,' '),at:l.submittedAt});
    const seen={};d.activity.forEach(e=>{const h=e.id!=null?crmHome(e.id):null;let label;
      if(e.type==='view')label=h?`Viewed ${h.name}`:`Visited the ${String(e.route||'home').replace(/-/g,' ')} page`;else if(e.type==='favorite')label=h?`Saved or unsaved ${h.name}`:'Changed saved homes';else if(e.type==='search')label='Searched for homes';else if(e.type==='sign-in')label='Signed in';else if(e.type==='sign-up')label='Created an account';else label=String(e.type).replace(/-/g,' ');
      const key=crmDay(e.at)+'|'+label;if(seen[key]){seen[key].count++;return;}seen[key]={group:'site',kind:'site',title:label,homeId:h?.id,at:e.at,count:1};items.push(seen[key]);});
    d.searches.forEach(s=>items.push({group:'site',kind:'site',title:'Saved a search',body:s.name||s.label||'',at:s.at}));
    d.alerts.forEach(a=>items.push({group:'site',kind:'site',title:`Turned on listing alerts${a.active?'':' (now off)'}`,body:a.name||a.label||'',at:a.at}));
    const shown=items.filter(x=>C.tl==='all'||(C.tl==='log'?x.group!=='site':x.group==='site')).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
    return `<div class="crm-tl-filter" role="group" aria-label="Show in timeline">${[['all','Everything'],['log','Notes & calls'],['site','Site activity']].map(([v,t])=>`<button type="button" data-action="crm-tl" data-tl="${v}" class="${C.tl===v?'on':''}" aria-pressed="${C.tl===v}">${t}</button>`).join('')}</div>
      <ol class="crm-timeline">${shown.map(x=>`<li class="k-${x.kind}"><span class="crm-tl-dot" aria-hidden="true"></span><div><header><b>${esc(x.title)}${x.count>1?` <small>(${x.count} times)</small>`:''}</b><time datetime="${esc(x.at)}" title="${esc(new Date(x.at).toLocaleString())}">${esc(crmRel(x.at))}</time></header>${x.body?`<p>${esc(x.body).replace(/\n/g,'<br>')}</p>`:''}${x.meta||x.homeId||x.id?`<footer>${x.meta?`<span>${esc(x.meta)}</span>`:''}${x.homeId?`<button type="button" class="adm-link" data-property="${x.homeId}">Open listing</button>`:''}${x.id?`<button type="button" class="adm-link danger" data-action="crm-note-del" data-id="${esc(x.id)}">Delete</button>`:''}</footer>`:''}</div></li>`).join('')||'<li class="crm-empty">Nothing here yet.</li>'}</ol>`;}

  function crmLeadPage(){const d=C.data;
    if(!d)return `<div class="crm-back"><button type="button" class="adm-link" data-action="crm-back">← Back</button></div><p class="crm-loading" role="status">${C.loading?'Loading contact…':'This contact could not be loaded.'}</p>`;
    const l={...d.lead,...(crmAll().find(x=>x.id===d.lead.id)||{})},p=l.profile||{},opt=(list,sel)=>list.map(x=>`<option ${x===sel?'selected':''}>${esc(x)}</option>`).join('');
    const kinds=MockAPI.NOTE_KINDS,outs=MockAPI.NOTE_OUTCOMES[C.kind]||[],t=crmToday();
    const tel=String(l.phone||'').replace(/[^\d+]/g,'');
    const saved=d.favorites.map(f=>crmHome(f.homeId)).filter(Boolean);
    return `<div class="crm-back"><button type="button" class="adm-link" data-action="crm-back">← Back to ${C.view==='pipeline'?'pipeline':C.view==='list'?'contacts':'dashboard'}</button></div>
      <header class="crm-lead-head"><span class="crm-avatar big">${esc(initials(l.name||l.email||'?'))}</span><div class="crm-lead-id"><h2>${esc(([l.firstName,l.middleName,l.lastName].filter(Boolean).join(' '))||l.name||'Unnamed contact')} <button type="button" class="crm-star ${l.starred?'on':''}" data-action="crm-star" data-id="${esc(l.id)}" aria-pressed="${l.starred}" aria-label="${l.starred?'Unstar':'Star'} this contact">★</button> ${crmClientBadge(l)}${rfLeadBadge(l,true)}</h2>
        <p><span class="ch-leadid" title="This contact's unique ID. Closed homes, closed loans and tasks link to it.">Contact ID ${esc(l.id)}</span> · ${crmSpouse(l)?`Spouse <button type="button" class="crm-inline-link" data-action="crm-open" data-id="${esc(l.spouseId)}">${esc(crmLeadLabel(crmSpouse(l)))}</button> · `:''}${l.dateOfBirth?`Born ${esc(crmDob(l.dateOfBirth))} · `:''}${l.creditScore!=null?`Credit score ${esc(crmScore(l))} · `:''}${l.referredBy?`Referred by ${esc(l.referredBy)} · `:''}${esc(l.type)}${l.transactionType?` · <span class="crm-txn">${esc(l.transactionType)}</span>`:''} · from ${esc(String(l.source||'—').replace(/-/g,' '))} · added ${esc(crmDate(l.submittedAt))}${l.registered?' · <span class="crm-reg">Has an account</span>':''}${l.archived?' · <span class="crm-reg">Archived</span>':''}</p>
        <div class="crm-contact">${l.email?`<a class="adm-mini ghost" href="mailto:${esc(l.email)}">Email</a>`:''}${tel?`<a class="adm-mini ghost" href="tel:${esc(tel)}">Call</a><a class="adm-mini ghost" href="sms:${esc(tel)}">Text</a>`:''}<button type="button" class="adm-mini ghost phone-only" data-action="tm-note">Log note</button><button type="button" class="adm-mini ghost phone-only" data-action="crm-add-task" data-id="${esc(l.id)}">+ Task</button><span class="adm-muted">${esc(l.email||'')}${l.phone?' · '+esc(l.phone):''}</span></div></div>
        <div class="crm-lead-side">${crmHeat(l)}${crmStageSel(l)}<div class="crm-lead-btns"><button type="button" class="adm-link" data-action="crm-archive" data-id="${esc(l.id)}" data-on="${l.archived?'0':'1'}">${l.archived?'Restore':'Archive'}</button><button type="button" class="adm-link danger" data-action="crm-delete" data-id="${esc(l.id)}">Delete</button></div></div></header>
      <div class="crm-stats">${[['Views',l.views],['Saved homes',l.saves],['Searches',l.searches],['Alerts',l.alerts],['Inquiries',l.inquiries],['Last contact',l.lastContactedAt?crmRel(l.lastContactedAt):'Never'],['Next follow-up',l.nextFollowUp?crmDate(l.nextFollowUp)+(l.nextFollowUp<t?' (overdue)':''):'None']].map(([k,v])=>`<div><span>${k}</span><b>${esc(String(v??0))}</b></div>`).join('')}</div>
      <div class="crm-lead-body"><div class="crm-lead-main">
        <form class="crm-panel crm-log" id="crmNoteForm"><header><h3>Log activity</h3></header><div class="crm-kinds" role="radiogroup" aria-label="Activity type">${kinds.map(([v,t])=>`<button type="button" role="radio" aria-checked="${C.kind===v}" class="${C.kind===v?'on':''}" data-action="crm-kind" data-kind="${v}">${t}</button>`).join('')}</div>
          <textarea name="body" rows="3" required placeholder="${C.kind==='note'?'Add a note…':C.kind==='call'?'What did you talk about?':C.kind==='meeting'?'Where did you meet, and what happened?':'What did you send?'}" aria-label="Details"></textarea>
          <div class="crm-log-row">${outs.length?`<label>Outcome<select name="outcome">${outs.map(o=>`<option>${esc(o)}</option>`).join('')}</select></label>`:''}<label>Next follow-up<input type="date" name="nextFollowUp" value="${esc(l.nextFollowUp||'')}"></label><button class="adm-mini">Save ${esc(kinds.find(k=>k[0]===C.kind)?.[1]||'note').toLowerCase()}</button></div></form>
        ${crmHomesPanel(l)}
        <section class="crm-panel"><header><h3>Timeline</h3></header>${crmTimeline(d)}</section>
      </div><aside class="crm-lead-aside">
        <form class="crm-panel" id="crmDetailsForm"><header><h3>Contact details</h3></header><div class="crm-grid one">
          <label>First name<input name="firstName" maxlength="60" value="${esc(l.firstName||'')}"></label><label>Middle name<input name="middleName" maxlength="60" value="${esc(l.middleName||'')}"></label><label>Last name<input name="lastName" maxlength="80" value="${esc(l.lastName||'')}"></label><label>Spouse<span class="crm-hint">pick from contacts</span>${crmSpouseSelect(l,l.spouseId||'')}</label><label>Date of birth<input name="dateOfBirth" type="date" min="1900-01-01" max="${MockAPI.localDay(new Date())}" value="${esc(l.dateOfBirth||'')}"></label>${refField(l.referredByRef||'',l.referredBy||'',l.id)}<datalist id="crmReferrers">${[...new Set(crmAll().map(x=>x.referredBy).concat(crmAll().map(x=>x.name)).filter(Boolean))].sort().map(x=>`<option value="${esc(x)}">`).join('')}</datalist><label>Credit score (last known)<input name="creditScore" type="number" min="300" max="850" step="1" inputmode="numeric" placeholder="300–850" value="${l.creditScore??''}"></label><label>Score as of<input name="creditScoreDate" type="date" min="1990-01-01" max="${MockAPI.localDay(new Date())}" value="${esc(l.creditScoreDate||'')}"></label><label>Email<input name="email" type="email" value="${esc(l.email)}"></label><label>Phone<input name="phone" type="tel" value="${esc(l.phone)}"></label>
          <label>Type<select name="type">${opt(MockAPI.LEAD_TYPES,l.type)}</select></label><label>Transaction type<select name="transactionType"><option value=""></option>${opt(MockAPI.TRANSACTION_TYPES,l.transactionType||'')}</select></label><label>Assigned to<select name="assignedTo"><option value="">Unassigned</option>${opt(crmOwners(),l.assignedTo)}</select></label>
          <label>Next follow-up<input name="nextFollowUp" type="date" value="${esc(l.nextFollowUp||'')}"></label><label>Tags<input name="tags" value="${esc((l.tags||[]).join(', '))}" placeholder="Comma separated"></label></div><div class="crm-form-foot"><button class="adm-mini">Save details</button></div></form>
        <form class="crm-panel" id="crmProfileForm"><header><h3>What they want</h3></header><div class="crm-grid two">
          <label>Min price<input name="priceMin" type="number" min="0" step="5000" value="${esc(p.priceMin??'')}"></label><label>Max price<input name="priceMax" type="number" min="0" step="5000" value="${esc(p.priceMax??'')}"></label>
          <label>Beds<input name="beds" type="number" min="0" max="12" value="${esc(p.beds??'')}"></label><label>Baths<input name="baths" type="number" min="0" max="12" step=".5" value="${esc(p.baths??'')}"></label>
          <label class="wide">Areas<input name="areas" value="${esc(p.areas||'')}" placeholder="Henderson, Summerlin…"></label>
          <label>Home type<select name="homeType"><option value="">Any</option>${opt(['Single family','Condo / townhome','Multi-family','Land','Mobile home'],p.homeType)}</select></label>
          <label>Timeframe<select name="timeframe"><option value="">Unknown</option>${opt(['0-3 months','3-6 months','6-12 months','12+ months','Just looking'],p.timeframe)}</select></label>
          <label>Financing<select name="financing"><option value="">Unknown</option>${opt(['Cash','Conventional','FHA','VA','USDA','Assume existing loan','Not sure'],p.financing)}</select></label>
          <label>Pre-approved<select name="preApproved"><option value="">Unknown</option>${opt(['Yes','In progress','No'],p.preApproved)}</select></label>
          <label class="wide">Lender<input name="lender" value="${esc(p.lender||'')}"></label><label class="wide">Motivation<textarea name="motivation" rows="2">${esc(p.motivation||'')}</textarea></label></div><div class="crm-form-foot"><button class="adm-btn">Save</button></div></form>
        <section class="crm-panel"><header><h3>Tasks</h3><span class="adm-muted">${d.tasks.filter(x=>x.status!=='Done').length} open${d.tasks.length?` · <button type="button" class="adm-link" data-action="crm-lead-tasks" data-id="${esc(l.id)}">Open in Task list</button>`:''}</span><button type="button" class="adm-mini crm-add-task" data-action="crm-add-task" data-id="${esc(l.id)}" title="Open the full task form for this contact">+ Add task</button></header>
          <ul class="crm-tasks">${d.tasks.map(x=>`<li class="${x.status==='Done'?'done':''}"><input type="checkbox" data-crm-task="${esc(x.id)}" ${x.status==='Done'?'checked':''} aria-label="Mark “${esc(x.task)}” done"><button type="button" class="crm-task-open" data-action="crm-open-task" data-id="${esc(x.id)}" data-lead="${esc(l.id)}" title="Open this task"><span>${esc(x.task)}</span><small>${x.dueDate?`${x.status!=='Done'&&x.dueDate<t?'<em class="late">Overdue</em> · ':''}Due ${esc(crmDate(x.dueDate))}`:'No due date'}${x.owner?' · '+esc(x.owner):''}${x.status&&x.status!=='Done'&&x.status!=='Not started'?' · '+esc(x.status):''}</small></button></li>`).join('')||'<li class="crm-empty">No tasks for this contact.</li>'}</ul>
          <form id="crmTaskForm" class="crm-task-add"><input name="task" required placeholder="New task, e.g. Send comps" aria-label="New task"><input name="dueDate" type="date" aria-label="Due date"><select name="owner" aria-label="Owner">${opt(crmOwners(),l.assignedTo||crmOwners()[0])}</select><button class="adm-mini">Add</button></form></section>
        ${crmRelPanel(l)}
        <section class="crm-panel"><header><h3>Closed homes</h3><button type="button" class="adm-link" data-action="ch-add-for-lead" data-id="${esc(l.id)}">+ Record a closing</button></header>${(()=>{const cs=crmHousehold(MockAPI.getClosed(),l);return cs.length?`<ul class="crm-plain ch-lead-list">${cs.map(c=>`<li><button type="button" class="adm-link rec-id" data-action="cp-open-home" data-id="${esc(c.id)}" title="Open closed home ${esc(c.id)}">${esc(c.id)}</button> ${spTag(c,l)}<b>${esc(c.address||'Address not given')}</b><br>${[c.salePrice!=null?chMoney(c.salePrice):'',esc(c.financing||''),c.noteRate!=null?rate3(c.noteRate):'',c.closeDate?'closed '+esc(chDate(c.closeDate)):''].filter(Boolean).join(' · ')}</li>`).join('')}</ul>`:'<p class="crm-empty">No closed homes recorded for this contact.</p>';})()}</section><section class="crm-panel"><header><h3>Closed loans</h3><span><button type="button" class="adm-link" data-action="cl-add-for-lead" data-id="${esc(l.id)}">+ Record a loan</button> <button type="button" class="adm-link" data-action="ls-add-for-lead" data-id="${esc(l.id)}" title="They closed with another lender: record what you know so Refi Opportunities can watch it">+ Lost loan</button></span></header>${(()=>{const cs=crmLoansFor(l);return cs.length?`<ul class="crm-plain ch-lead-list">${cs.map(c=>`<li><button type="button" class="adm-link rec-id" data-action="lp-open-loan" data-id="${esc(c.id)}" title="Open closed loan ${esc(c.id)}">${esc(c.id)}</button> ${loanTag(c,l)}<b>${esc(c.address)}</b><br>${usd(c.loanAmount)} ${esc(c.loanType||'')} ${esc(c.loanPurpose?'· '+c.loanPurpose:'')}${c.interestRate!=null?' · '+rate3(c.interestRate):''}${c.lender?' · '+esc(c.lender):''} · signed ${esc(chDate(c.closingDate))}${c.internalLoanNo?`<br><small class="adm-muted">Loan # ${esc(c.internalLoanNo)}</small>`:''}</li>`).join('')}</ul>`:'<p class="crm-empty">No closed loans recorded for this contact.</p>';})()}</section>
        <section class="crm-panel"><header><h3>Saved homes</h3><span class="adm-muted">${saved.length}</span></header><ul class="crm-homes">${saved.map(h=>`<li><button type="button" data-property="${h.id}"><img src="${esc(h.image)}" alt="" loading="lazy"><span><b>${esc(h.name)}</b><small>${usd(h.price)} · ${esc(h.city)}${h.assumable?' · Assumable':''}</small></span></button></li>`).join('')||`<li class="crm-empty">${l.registered||d.activity.length?'No saved homes.':'Not linked to site activity. Contacts link automatically when they send a form or sign up on this site.'}</li>`}</ul>
          ${d.searches.length||d.alerts.length?`<h4>Searches and alerts</h4><ul class="crm-plain">${d.searches.map(s=>`<li>Saved search${s.name?': '+esc(s.name):''} · ${esc(crmDate(s.at))}</li>`).join('')}${d.alerts.map(a=>`<li>Listing alert${a.name?': '+esc(a.name):''} · ${a.active?'on':'off'}</li>`).join('')}</ul>`:''}
          ${d.related.length?`<h4>Other records with this email</h4><ul class="crm-plain">${d.related.map(r=>`<li><button type="button" class="adm-link" data-action="crm-open" data-id="${esc(r.id)}">${esc(r.id)}</button> · ${esc(r.status)} · ${esc(crmDate(r.submittedAt))}</li>`).join('')}</ul>`:''}</section>
      </aside></div>`;}

  /* Contact screen layout: Customize layout lets an admin drag panels (within or across the two columns), move them with
     arrows, hide or show them, and reset. Saved in the database for all admins (setting crm_layout). Panels are known by
     their titles; a panel added later shows up in its usual column. */
  const crmWid=p=>{const h=p.querySelector(':scope>header h3');return String(h?h.textContent:'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'panel';};
  function crmLayoutNow(body){const ids=c=>c?[...c.children].filter(e=>e.dataset.w).map(e=>e.dataset.w):[];
    return {top:ids(body.querySelector(':scope>.crm-lead-top')),left:ids(body.querySelector('.crm-lead-main')),right:ids(body.querySelector('.crm-lead-aside')),hidden:[...body.querySelectorAll('[data-w].w-hidden')].map(e=>e.dataset.w)};}
  function crmLayoutApply(body){body.dataset.lay='1';const L=body.querySelector('.crm-lead-main'),R=body.querySelector('.crm-lead-aside');if(!L||!R)return;
    // Full-width area above the two columns; the contact stat boxes start there as a panel of their own.
    let T=body.querySelector(':scope>.crm-lead-top');if(!T){T=document.createElement('div');T.className='crm-lead-top';body.prepend(T);}
    const st=body.parentNode&&body.parentNode.querySelector(':scope>.crm-stats');
    if(st){const w=document.createElement('div');w.className='crm-panel w-plain';w.dataset.w='contact-stats';w.setAttribute('aria-label','Contact stats');T.appendChild(w);w.appendChild(st);}
    const panels=[...T.children,...L.children,...R.children].filter(e=>e.classList.contains('crm-panel'));panels.forEach(p=>{if(!p.dataset.w)p.dataset.w=crmWid(p);});
    const homeCol=new Map(panels.map(p=>[p.dataset.w,p.parentNode]));
    const lay=MockAPI.getCrmLayout&&MockAPI.getCrmLayout(),by=new Map(panels.map(p=>[p.dataset.w,p]));
    if(lay){[['top',T],['left',L],['right',R]].forEach(([k,col])=>(lay[k]||[]).forEach(id=>{const p=by.get(id);if(p){col.appendChild(p);by.delete(id);}}));
      by.forEach((p,id)=>homeCol.get(id).appendChild(p));}
    const hidden=new Set(lay&&lay.hidden||[]),edit=!!C.layEdit;body.classList.toggle('w-on',edit);
    panels.forEach(p=>{const h=hidden.has(p.dataset.w);p.classList.toggle('w-hidden',h);p.hidden=h&&!edit;p.classList.toggle('w-edit',edit);p.draggable=edit;
      p.querySelector(':scope>.w-tools')?.remove();
      if(edit){const t=document.createElement('div');t.className='w-tools';t.innerHTML=`<span class="w-grip" title="Drag to move">⋮⋮</span><b class="w-name">${p.dataset.w==='contact-stats'?'Contact stats':''}</b><button type="button" data-w-move="top" title="Move to the full-width area at the top" aria-label="Move to full width">⇧</button><button type="button" data-w-move="left" title="Move to the left column" aria-label="Move left">←</button><button type="button" data-w-move="up" title="Move up" aria-label="Move up">↑</button><button type="button" data-w-move="down" title="Move down" aria-label="Move down">↓</button><button type="button" data-w-move="right" title="Move to the right column" aria-label="Move right">→</button><button type="button" data-w-move="hide" class="w-hide">${h?'Show':'Hide'}</button>`;p.prepend(t);}});
    // Toolbar
    body.querySelector(':scope>.w-bar')?.remove();const bar=document.createElement('div');bar.className='w-bar';
    const nh=panels.filter(p=>p.classList.contains('w-hidden')).length;
    bar.innerHTML=edit?`<b>Customize layout</b><span class="adm-muted">Drag a panel by its ⋮⋮ grip, or use the arrows (⇧ puts it full width across the top). Hidden panels show faded here; click Show to bring one back.</span><button type="button" class="adm-mini" data-w-act="done">Done</button><button type="button" class="adm-link" data-w-act="reset">Reset to standard layout</button><span class="w-saved adm-muted" aria-live="polite"></span>`
      :`<button type="button" class="adm-link" data-w-act="edit">⚙ Customize layout</button>${nh?`<span class="adm-muted">${nh} panel${nh===1?'':'s'} hidden</span>`:''}`;
    body.prepend(bar);
    if(body.dataset.wired)return;body.dataset.wired='1';
    const save=async()=>{const lay=crmLayoutNow(body),n=body.querySelector('.w-saved');if(n)n.textContent='Saving…';const res=await MockAPI.saveCrmLayout(lay);const m=body.querySelector('.w-saved');if(m)m.textContent=res&&res.ok===false?(res.error||'Not saved.'):'Saved for all admins.';};
    body.addEventListener('click',async e=>{const a=e.target.closest('[data-w-act]'),m=e.target.closest('[data-w-move]');if(!a&&!m)return;e.preventDefault();e.stopPropagation();
      if(a){const act=a.dataset.wAct;if(act==='edit'){C.layEdit=true;crmLayoutApply(body);}else if(act==='done'){C.layEdit=false;crmLayoutApply(body);}
        else if(act==='reset'){if(!confirm('Put the contact screen back to the standard layout for all admins?'))return;await MockAPI.resetCrmLayout();C.layEdit=false;paint();}return;}
      const p=m.closest('[data-w]'),col=p.parentNode,how=m.dataset.wMove;
      if(how==='up'&&p.previousElementSibling)col.insertBefore(p,p.previousElementSibling);
      else if(how==='down'&&p.nextElementSibling)col.insertBefore(p.nextElementSibling,p);
      else if(how==='left')L.appendChild(p);else if(how==='right')R.appendChild(p);else if(how==='top')T.appendChild(p);
      else if(how==='hide'){const h=!p.classList.contains('w-hidden');p.classList.toggle('w-hidden',h);m.textContent=h?'Show':'Hide';}
      p.scrollIntoView({block:'nearest',behavior:'smooth'});await save();});
    let drag=null;
    body.addEventListener('dragstart',e=>{const p=e.target.closest&&e.target.closest('[data-w].w-edit');if(!p||e.target!==p)return;drag=p;p.classList.add('w-dragging');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',p.dataset.w);}catch{}});
    body.addEventListener('dragover',e=>{if(!drag)return;const col=e.target.closest('.crm-lead-main,.crm-lead-aside,.crm-lead-top');if(!col||!body.contains(col))return;e.preventDefault();
      const after=[...col.children].filter(x=>x.dataset.w&&x!==drag).find(x=>{const r=x.getBoundingClientRect();return e.clientY<r.top+r.height/2;});
      if(after)col.insertBefore(drag,after);else col.appendChild(drag);});
    body.addEventListener('dragend',async()=>{if(!drag)return;drag.classList.remove('w-dragging');drag=null;await save();});}
  /* Admin Overview and CRM Dashboard: Customize layout on a 6-column grid. Each panel can be moved (drag or arrows),
     sized (⅓ ½ ⅔ Full) and hidden; saved per screen in the database for all admins (settings layout:overview,
     layout:crmdash). The standard layout matches the screens as built. */
  const BOARD_W=[[2,'⅓'],[3,'½'],[4,'⅔'],[6,'Full']];
  function boardWidgets(root){const scr=root.dataset.screen,out=[];
    const wrap=(el,id,label,span)=>{const w=document.createElement('div');w.className='crm-panel w-plain w-cell';w.dataset.w=id;w.dataset.label=label;el.replaceWith(w);w.appendChild(el);out.push([w,span]);};
    const slug=t=>String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'panel';
    if(scr==='overview'){const pb=root.querySelector(':scope>.tk-pri-boxes');if(pb)wrap(pb,'priority-due-today','Priority due today',6);const k=root.querySelector('.adm-kpis');if(k)wrap(k,'kpis','Key numbers',6);
      root.querySelectorAll('section.adm-panel').forEach(p=>{if(p.closest('.w-cell'))return;const h=p.querySelector(':scope>header h3');const row=p.parentNode;
        const span=p.classList.contains('wide')?4:row.classList.contains('adm-row')?2:6;p.classList.add('w-cell');p.dataset.w=slug(h&&h.textContent);out.push([p,span]);});}
    else{const k=root.querySelector('.crm-kpis');if(k)wrap(k,'kpis','Key numbers',6);
      root.querySelectorAll('.crm-dash > .crm-panel').forEach(p=>{const h=p.querySelector(':scope>header h3');p.classList.add('w-cell');p.dataset.w=slug(h&&h.textContent);out.push([p,2]);});}
    return out;}
  function boardApply(root){root.dataset.lay='1';const scr=root.dataset.screen,ws=boardWidgets(root);if(!ws.length)return;
    const board=document.createElement('div');board.className='w-board';ws[0][0].parentNode.insertBefore(board,ws[0][0]);
    const def=new Map(ws.map(([el,sp])=>[el.dataset.w,sp]));ws.forEach(([el])=>board.appendChild(el));
    root.querySelectorAll('.adm-row,.crm-dash').forEach(r=>{if(!r.children.length)r.remove();});
    const lay=MockAPI.getLayout&&MockAPI.getLayout(scr)||null,by=new Map(ws.map(([el])=>[el.dataset.w,el]));
    if(lay&&lay.order)lay.order.forEach(id=>{const el=by.get(id);if(el)board.appendChild(el);});
    if(lay&&lay.order)ws.forEach(([el])=>{if(!lay.order.includes(el.dataset.w))board.appendChild(el);});
    A.boardEdit=A.boardEdit||{};
    const paintBoard=()=>{const edit=!!A.boardEdit[scr],hid=new Set((MockAPI.getLayout(scr)||{}).hidden||[]),sp=(MockAPI.getLayout(scr)||{}).span||{};
      root.classList.toggle('w-on',edit);
      [...board.children].forEach(el=>{const id=el.dataset.w,h=el.classList.contains('w-hidden')||(!el.dataset.touched&&hid.has(id));el.classList.toggle('w-hidden',h);el.hidden=h&&!edit;
        const span=Number(el.dataset.span||sp[id]||def.get(id)||6);el.dataset.span=span;el.style.gridColumn=`span ${span}`;
        el.classList.toggle('w-edit',edit);el.draggable=edit;el.querySelector(':scope>.w-tools')?.remove();
        if(edit){const t=document.createElement('div');t.className='w-tools';t.innerHTML=`<span class="w-grip" title="Drag to move">⋮⋮</span>${el.dataset.label?`<b class="w-name">${esc(el.dataset.label)}</b>`:''}<button type="button" data-b-move="up" title="Move earlier" aria-label="Move earlier">↑</button><button type="button" data-b-move="down" title="Move later" aria-label="Move later">↓</button><span class="w-widths" role="group" aria-label="Width">${BOARD_W.map(([n,l])=>`<button type="button" data-b-span="${n}" class="${n===span?'on':''}" title="${l==='Full'?'Full width':l+' of the width'}">${l}</button>`).join('')}</span><button type="button" data-b-move="hide" class="w-hide">${h?'Show':'Hide'}</button>`;el.prepend(t);}});
      root.querySelector(':scope>.w-bar')?.remove();const bar=document.createElement('div');bar.className='w-bar';const nh=[...board.children].filter(e=>e.classList.contains('w-hidden')).length;
      bar.innerHTML=edit?`<b>Customize layout</b><span class="adm-muted">Drag a panel by its ⋮⋮ grip or use ↑ ↓; pick a width (⅓ ½ ⅔ Full); Hide removes a panel.</span><button type="button" class="adm-mini" data-b-act="done">Done</button><button type="button" class="adm-link" data-b-act="reset">Reset to standard layout</button><span class="w-saved adm-muted" aria-live="polite">${esc((A.boardMsg||{})[scr]||'')}</span>`
        :`<button type="button" class="adm-link" data-b-act="edit">⚙ Customize layout</button>${nh?`<span class="adm-muted">${nh} panel${nh===1?'':'s'} hidden</span>`:''}`;
      board.parentNode.insertBefore(bar,board);};
    const now=()=>{const kids=[...board.children];return {order:kids.map(e=>e.dataset.w),span:Object.fromEntries(kids.map(e=>[e.dataset.w,Number(e.dataset.span)])),hidden:kids.filter(e=>e.classList.contains('w-hidden')).map(e=>e.dataset.w)};};
    const save=async()=>{[...board.children].forEach(e=>{e.dataset.touched='1';});const n=root.querySelector('.w-saved');if(n)n.textContent='Saving…';const res=await MockAPI.saveLayout(scr,now());A.boardMsg=A.boardMsg||{};A.boardMsg[scr]=res&&res.ok===false?(res.error||'Not saved.'):'Saved for all admins.';const m=root.querySelector('.w-saved');if(m)m.textContent=A.boardMsg[scr];};
    paintBoard();
    root.addEventListener('click',async e=>{const a=e.target.closest('[data-b-act]'),m=e.target.closest('[data-b-move],[data-b-span]');if(!a&&!m)return;e.preventDefault();e.stopPropagation();
      if(a){const act=a.dataset.bAct;if(act==='edit'){A.boardEdit[scr]=true;(A.boardMsg=A.boardMsg||{})[scr]='';paintBoard();}else if(act==='done'){A.boardEdit[scr]=false;paintBoard();}
        else if(act==='reset'){if(!confirm('Put this screen back to the standard layout for all admins?'))return;await MockAPI.resetLayout(scr);A.boardEdit[scr]=false;paint();}return;}
      const el=m.closest('[data-w]');
      if(m.dataset.bSpan){el.dataset.span=m.dataset.bSpan;}
      else if(m.dataset.bMove==='up'&&el.previousElementSibling)board.insertBefore(el,el.previousElementSibling);
      else if(m.dataset.bMove==='down'&&el.nextElementSibling)board.insertBefore(el.nextElementSibling,el);
      else if(m.dataset.bMove==='hide')el.classList.toggle('w-hidden');
      await save();paintBoard();el.scrollIntoView({block:'nearest',behavior:'smooth'});});
    let drag=null;
    board.addEventListener('dragstart',e=>{const el=e.target.closest&&e.target.closest('[data-w].w-edit');if(!el||e.target!==el)return;drag=el;el.classList.add('w-dragging');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',el.dataset.w);}catch{}});
    board.addEventListener('dragover',e=>{if(!drag)return;e.preventDefault();const over=e.target.closest&&e.target.closest('.w-board>[data-w]');if(!over||over===drag)return;
      const r=over.getBoundingClientRect(),after=e.clientY>r.bottom-r.height/3||(e.clientY>=r.top+r.height/3&&e.clientX>r.left+r.width/2);board.insertBefore(drag,after?over.nextElementSibling:over);});
    board.addEventListener('dragend',async()=>{if(!drag)return;drag.classList.remove('w-dragging');drag=null;await save();paintBoard();});}
  function admLeads(){if(MockAPI.getLeads()==null||DataPorts.mode!=='database')return `<p class="crm-empty big">The CRM needs the database. Start the site with the local server and sign in as an admin.</p>`;
    return crmNav()+(C.lead?crmLeadPage():C.view==='pipeline'?crmPipeline():C.view==='dups'?crmDups():C.view==='list'?crmList():`<div class="w-screen" data-screen="crmdash">${crmDashboard()}</div>`);}

  async function crmLoad(id,{quiet=false}={}){C.lead=id;if(!quiet){C.data=null;C.loading=true;paintAdm();}const res=await MockAPI.leadDetail(id);C.loading=false;if(C.lead!==id)return;C.data=res&&res.ok!==false?res:null;if(!C.data&&res&&res.error)feedback(res.error);paintAdm();}
  const crmDone=(res,msg)=>{feedback(res&&res.ok===false?res.error:msg);return !(res&&res.ok===false);};

  async function crmDo(action,t){const id=t.dataset.id;
    if(action==='crm-view'){C.view=t.dataset.view;C.lead=null;C.data=null;if(t.dataset.sort)A.crmSort=t.dataset.sort;paintAdm();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    if(action==='crm-filter'){Object.assign(A,{crmIns:t.dataset.ins||'',crmTxn:'',crmQ:'',crmKind:t.dataset.kind||'',crmStage:t.dataset.stage||'',crmType:'',crmSrc:t.dataset.src||'',crmTag:'',crmHeat:t.dataset.heat||'',crmOwner:'',crmShow:'active'});C.star=false;C.view='list';C.lead=null;paintAdm();return true;}
    if(action==='crm-dup-merge'){const x=crmDupGroups().find(g=>g.key===t.dataset.key);if(!x)return true;const keep=C.dup.keep[x.key]||x.recs[0].l.id;
      if(!confirm(`Merge ${x.ids.filter(i=>i!==keep).join(', ')} into ${keep}? The other contact${x.ids.length>2?'s are':' is'} deleted after everything is moved to ${keep}.`))return true;
      C.dup.busy=`Merging into ${keep}…`;paintAdm();const res=await crmDupMerge(x);C.dup.busy=null;delete C.dup.keep[x.key];
      C.dup.result=res&&res.ok?`Merged ${res.removed.join(', ')} into ${res.keep}.${res.notes&&res.notes.length?' Saved as a note: '+res.notes.join('; ')+'.':''}`:'';feedback(res&&res.ok?C.dup.result:(res&&res.error)||'The merge did not go through.');paintAdm();return true;}
    if(action==='crm-dup-all'){const list=crmDupGroups().filter(g=>!g.why.length);if(!list.length)return true;
      if(!confirm(`Merge ${list.length} groups? In each group the contact marked Keep stays and the others (${list.reduce((n,g)=>n+g.ids.length-1,0)} contacts) are deleted after their closings, tasks and notes move to it. Flagged groups are skipped.`))return true;
      C.dup.busy='Saving a backup first…';paintAdm();const snap=await MockAPI.backupSave('Before merging duplicates');
      if(!(snap&&snap.ok)){bkDownload('Before merging duplicates');await new Promise(r=>setTimeout(r,3000));}
      let done=0,removed=0;const fails=[];for(const x of list){C.dup.busy=`Merging ${done+1} of ${list.length}: ${x.name}…`;paintAdm();const res=await crmDupMerge(x,{pull:false});done++;if(res&&res.ok)removed+=res.removed.length;else fails.push(`${x.name}: ${res&&res.error||'failed'}`);}
      await MockAPI.refresh();C.dup.busy=null;C.dup.keep={};C.dup.result=`Merged ${list.length-fails.length} groups; ${removed} duplicate contacts removed.${fails.length?' Not merged: '+fails.join('; '):''}`;feedback(C.dup.result);paintAdm();return true;}
    if(action==='crm-dup-not'){const x=crmDupGroups().find(g=>g.key===t.dataset.key);if(!x)return true;const res=await MockAPI.notDuplicate(x.ids);feedback(res&&res.ok?`${x.name}: marked as not a duplicate.`:(res&&res.error)||'Not saved.');paintAdm();return true;}
    if(action==='crm-dup-unhide'){for(const k of MockAPI.getNotDuplicates())await MockAPI.notDuplicate(k.split(','),true);paintAdm();return true;}
    if(action==='crm-insight'){A.crmIns=A.crmIns===t.dataset.ins?'':t.dataset.ins;C.sel.clear?.();paintAdm();return true;}
    if(action==='crm-insight-toggle'){A.crmInsHide=!A.crmInsHide;try{localStorage.setItem('crmInsHide',A.crmInsHide?'1':'');}catch{}paintAdm();return true;}
    if(action==='crm-stagebar'){A.crmStage=A.crmStage===t.dataset.stage?'':t.dataset.stage;paintAdm();return true;}
    if(action==='crm-clear'){Object.assign(A,{crmIns:'',crmTxn:'',crmQ:'',crmKind:'',crmStage:'',crmType:'',crmSrc:'',crmTag:'',crmHeat:'',crmOwner:'',crmShow:'active'});C.star=false;paintAdm();return true;}
    if(action==='crm-star-filter'){C.star=!C.star;paintAdm();return true;}
    if(action==='user-lead'){A.tab='leads';C.view='list';C.add=false;C.dupe=null;crmLoad(id);paint();root.scrollTo({top:0,behavior:'instant'});return true;}
    if(action==='crm-open'){C.add=false;C.dupe=null;crmLoad(id);root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    if(action==='crm-back'){C.lead=null;C.data=null;paintAdm();return true;}
    if(action==='crm-wipe'){if(C.wipe){C.wipe=null;paintAdm();return true;}C.add=false;C.imports=null;C.wipe={loading:true};paintAdm();const res=await MockAPI.deleteAllLeads();C.wipe=res&&res.ok?{counts:res}:{error:res&&res.error||'Could not count the contacts.'};paintAdm();$('#crmWipeForm [name=confirm]')?.focus();return true;}
    if(action==='crm-add'){C.add=!C.add;C.dupe=null;C.draft={};C.imports=null;paintAdm();if(C.add)$('#crmAddForm [name=firstName]')?.focus();return true;}
    if(action==='crm-import'){C.imports=C.imports?null:[];C.add=false;paintAdm();return true;}
    if(action==='crm-import-template'){download('contact-import-template.csv',toCSV([{'First name':'Jordan','Last name':'Sample','Date of birth':'1988-04-12','Referred by':'Alex Rivera','Credit score':'742','Score as of':'2026-11-15',Email:'jordan@example.com',Phone:'702-555-0100',Type:'Buyer','Transaction type':'Both Home and Loans',Stage:'New',Source:'Open house',Tags:'Henderson; First-time buyer','Assigned to':'','Follow-up date':'2026-12-15',Notes:'Met at the Saturday open house.'}]),'text/csv');return true;}
    if(action==='crm-star'){const l=crmAll().find(x=>x.id===id);if(!l)return true;const res=await MockAPI.updateLead(id,{starred:!l.starred});crmDone(res,l.starred?'Starred.':'Star removed.');if(C.lead===id)crmLoad(id,{quiet:true});else paintAdm();return true;}
    if(action==='crm-archive'){const on=t.dataset.on==='1';const res=await MockAPI.updateLead(id,{archived:on});crmDone(res,on?'Contact archived.':'Contact restored.');crmLoad(id,{quiet:true});return true;}
    if(action==='crm-delete'){const l=crmAll().find(x=>x.id===id);if(!confirm(`Delete ${l?.name||'this contact'} and all of its notes? This cannot be undone. To keep the history, use Archive instead.`))return true;const res=await MockAPI.deleteLead(id);if(crmDone(res,'Contact deleted.')){C.lead=null;C.data=null;}paintAdm();return true;}
    if(action==='crm-kind'){C.kind=t.dataset.kind;const body=$('#crmNoteForm textarea')?.value||'';paintAdm();const ta=$('#crmNoteForm textarea');if(ta){ta.value=body;ta.focus();}return true;}
    if(action==='crm-tl'){C.tl=t.dataset.tl;paintAdm();return true;}
    if(action==='crm-note-del'){if(!confirm('Delete this entry from the timeline?'))return true;const res=await MockAPI.deleteNote(id);crmDone(res,'Entry deleted.');crmLoad(C.lead,{quiet:true});return true;}
    if(action==='crm-open-task-lead'){A.tab='leads';C.view='list';C.add=false;paint();crmLoad(id);root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    if(action==='crm-rel-del'){if(!confirm('Unlink these two contacts? Their records are not changed.'))return true;const res=await MockAPI.unlinkLead(id);feedback(res&&res.ok===false?res.error:'Unlinked.');paint();return true;}
    if(action==='crm-add-task'){/* Full task form on the Tasks page, linked to this contact. */
      const me=MockAPI.currentUser&&MockAPI.currentUser();Object.assign(A,{tab:'tasks',taskFrom:id,taskQ:'',taskSt:'',taskPri:'',taskOwner:'',taskCat:'',taskDue:'',taskLead:id,taskEdit:'new',taskCopy:{owner:me?.name||'',priority:'3',frequency:'One-time',status:'Not started',leadId:id}});paint();admTop&&admTop();
      setTimeout(()=>{const f=$('#admTaskForm');if(!f)return;typeof taskFormFit==='function'&&taskFormFit();f.scrollIntoView({block:'nearest',behavior:'smooth'});f.elements.task?.focus({preventScroll:true});},0);return true;}
    if(action==='crm-open-task'){/* Open this task in the full task form; Close or "Back to contact" returns here. */
      Object.assign(A,{tab:'tasks',taskQ:'',taskSt:'',taskPri:'',taskOwner:'',taskCat:'',taskDue:'',taskLead:t.dataset.lead,taskEdit:id,taskCopy:null,taskFrom:t.dataset.lead});paint();admTop&&admTop();
      setTimeout(()=>{const f=$('#admTaskForm');if(!f)return;typeof taskFormFit==='function'&&taskFormFit();f.scrollIntoView({block:'center',behavior:'smooth'});},0);return true;}
    if(action==='crm-lead-tasks'){Object.assign(A,{tab:'tasks',taskEdit:null,taskQ:'',taskSt:'',taskPri:'',taskOwner:'',taskCat:'',taskDue:'',taskLead:id});paint();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    if(action==='crm-bulk-task'){const text=prompt(`Task to create for each of the ${C.sel.size} selected contacts:`);if(!text||!text.trim())return true;const due=(prompt('Due date (YYYY-MM-DD), or leave blank:','')||'').trim();if(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due)){feedback('Use a date like 2026-12-15.');return true;}
      let made=0,err='';for(const lid of C.sel){const l=crmAll().find(x=>x.id===lid);if(!l)continue;const res=await MockAPI.saveTask({task:text.trim(),dueDate:due,owner:l.assignedTo||crmOwners()[0]||'',priority:'2',frequency:'One-time',status:'Not started',category:'Homes',leadId:l.id});if(res&&res.ok===false)err=res.error;else made++;}
      feedback(err?`Created ${made} tasks. ${err}`:`Created ${made} task${made===1?'':'s'}. They are in the Tasks tab.`);paintAdm();return true;}
    if(action==='crm-bulk-clear'){C.sel.clear();paintAdm();return true;}
    if(action==='crm-bulk-tag'){const tag=prompt('Tag to add to the selected contacts:');if(!tag||!tag.trim())return true;const res=await MockAPI.bulkLeads(C.sel,{addTag:tag.trim()});crmDone(res,`Tagged ${C.sel.size} contacts.`);paintAdm();return true;}
    if(action==='crm-bulk-archive'){const on=t.dataset.on==='1';const res=await MockAPI.bulkLeads(C.sel,{archived:on});if(crmDone(res,`${on?'Archived':'Restored'} ${C.sel.size} contacts.`))C.sel.clear();paintAdm();return true;}
    return false;}

  document.addEventListener('change',async e=>{const s=e.target.closest&&e.target.closest('select[data-rel-link]');if(!s||!C.lead)return;
    const res=await MockAPI.linkLead(C.lead,s.dataset.relLink,s.value);feedback(res&&res.ok===false?res.error||'Not changed.':'Relationship changed.');paint();});
  async function crmSubmit(f){const d=Object.fromEntries(new FormData(f));
    if(f.id==='crmWipeForm'){const err=$('.auth-error',f),v=f.elements.confirm.value.trim();if(v!=='DELETE'){err.hidden=false;err.textContent='Type DELETE in capital letters to confirm.';f.elements.confirm.focus();return;}
      const btn=$('button[type=submit]',f);btn.disabled=true;btn.textContent='Deleting…';const res=await MockAPI.deleteAllLeads('DELETE');
      if(!res||res.ok===false){btn.disabled=false;btn.textContent='Delete contacts';err.hidden=false;err.textContent=res&&res.error||'The contacts were not deleted.';return;}
      C.wipe={done:res};C.lead=null;C.sel=new Set();feedback(`${res.deleted} contact${res.deleted===1?'':'s'} deleted.`);paintAdm();return;}
    if(f.id==='crmAddForm'){const res=await MockAPI.createLead({...d,tags:d.tags});if(res&&res.duplicateId){C.dupe=res.duplicateId;C.draft=d;paintAdm();$('#crmAddForm [name=email]')?.focus();return;}if(crmDone(res,'Contact added.')){C.add=false;C.dupe=null;C.draft={};crmLoad(res.id);}else{C.draft=d;}return;}
    if(f.id==='crmNoteForm'){const res=await MockAPI.addNote(C.lead,{kind:C.kind,body:d.body,outcome:d.outcome||'',nextFollowUp:d.nextFollowUp||''});if(crmDone(res,'Logged.'))crmLoad(C.lead,{quiet:true});return;}
    if(f.id==='crmDetailsForm'){
      // A name typed in the Spouse search box but never picked from the list would be dropped without a word (Dec 29, 2026).
      {const sp=f.querySelector('select[name="spouseId"]'),box=sp&&sp.parentElement.querySelector('input.lead-search'),typed=box&&box.value.trim(),orig=f.dataset.orig?(JSON.parse(f.dataset.orig).spouseId||''):'';
       if(typed&&(sp.value||'')===orig){const hit=sp.value?sp.options[sp.selectedIndex]:null;if(!hit||!hit.text.toLowerCase().includes(typed.toLowerCase())){feedback('Pick the spouse from the list under the Spouse search box, then save. Nothing was saved yet.');box.focus();return;}}}
      const all={firstName:d.firstName,middleName:d.middleName||'',lastName:d.lastName,spouseId:d.spouseId||'',dateOfBirth:d.dateOfBirth||'',referredBy:d.referredBy||'',referredByRef:d.referredByRef||'',creditScore:d.creditScore||'',creditScoreDate:d.creditScoreDate||'',email:d.email,phone:d.phone,type:d.type,transactionType:d.transactionType||'',assignedTo:d.assignedTo,nextFollowUp:d.nextFollowUp||null,tags:d.tags};
      // Send only what changed here, so edits made to other fields on another device are kept.
      const was=crmAll().find(x=>x.id===C.lead)||{},same=(a,b)=>String(Array.isArray(a)?a.join(','):a??'').trim()===String(Array.isArray(b)?b.join(','):b??'').trim();
      const patch=f.dataset.orig?Object.fromEntries(Object.entries(all).filter(([k,v])=>!same(v,JSON.parse(f.dataset.orig)[k]))):all;
      if(!Object.keys(patch).length){feedback('No changes to save.');return;}
      const res=await MockAPI.updateLead(C.lead,patch);if(crmDone(res,'Details saved.'))crmLoad(C.lead,{quiet:true});return;}
    if(f.id==='crmProfileForm'){const res=await MockAPI.updateLead(C.lead,{profile:d});if(crmDone(res,'Saved.'))crmLoad(C.lead,{quiet:true});return;}
    if(f.id==='crmRelForm'){if(!d.otherId){feedback('Pick a contact to link.');return;}const res=await MockAPI.linkLead(C.lead,d.otherId,d.relationship);if(res&&res.ok===false){feedback(res.error||'Not linked.');return;}feedback('Contacts linked.');paint();return;}
    if(f.id==='crmTaskForm'){const l=C.data?.lead;const res=await MockAPI.saveTask({task:d.task,dueDate:d.dueDate,owner:d.owner,priority:'2',category:'Homes',leadId:C.lead});if(crmDone(res,'Task added.'))crmLoad(C.lead,{quiet:true});return;}}

  /* Inputs inside the CRM that are not filters. Returns true when handled. */
  function crmInput(e){const el=e.target;
    if(el.matches('[data-crm-sel]')){if(e.type!=='change')return true;const id=el.dataset.crmSel;el.checked?C.sel.add(id):C.sel.delete(id);paintAdm();return true;}
    if(el.matches('[data-crm-all]')){if(e.type!=='change')return true;const ls=crmFiltered();if(el.checked)ls.forEach(l=>C.sel.add(l.id));else ls.forEach(l=>C.sel.delete(l.id));paintAdm();return true;}
    if(el.matches('[data-crm-txn]')){if(e.type!=='change')return true;const id=el.dataset.crmTxn,v=el.value;el.disabled=true;
      MockAPI.updateLead(id,{transactionType:v}).then(res=>{el.disabled=false;el.classList.toggle('empty',!v);if(res&&res.ok===false){feedback(res.error||'Not saved.');paintAdm();}else feedback(v?`Transaction type set to ${v}.`:'Transaction type cleared.');});return true;}
    if(el.matches('[data-crm-bulk]')){if(e.type!=='change'||!el.value)return true;const k=el.dataset.crmBulk,v=el.value==='__none'?'':el.value;MockAPI.bulkLeads(C.sel,{[k]:v}).then(res=>{crmDone(res,`Updated ${C.sel.size} contacts.`);paintAdm();});return true;}
    if(el.matches('[data-crm-task]')){if(e.type!=='change')return true;const task=MockAPI.getTasks().find(x=>x.id===el.dataset.crmTask)||C.data?.tasks.find(x=>x.id===el.dataset.crmTask);if(task)MockAPI.patchTask(task,{status:el.checked?'Done':'Not started'}).then(res=>{crmDone(res,el.checked?'Task done.':'Task reopened.');crmLoad(C.lead,{quiet:true});});return true;}
    if(el.id==='crmImportFile'){if(e.type!=='change')return true;const file=el.files&&el.files[0];el.value='';crmImport(file);return true;}
    if(e.type==='change'&&el.dataset.lead&&C.lead===el.dataset.lead){MockAPI.setLeadStatus(el.dataset.lead,el.value);feedback('Stage updated.');setTimeout(()=>crmLoad(C.lead,{quiet:true}),400);return true;}
    return false;}

  async function crmImport(file){if(!file)return;C.imports=[{state:'wait',text:'Reading '+file.name+'…'}];paintAdm();
    let rows=[];try{rows=await rowsFromFile(file);}catch(err){C.imports=[{state:'bad',text:'Could not read that file: '+(err.message||err)}];paintAdm();return;}
    // Headers match ignoring case, spaces and punctuation ("Transaction Type", "transaction_type", "TRANSACTION-TYPE").
    const hn=k=>String(k).toLowerCase().replace(/[^a-z0-9]/g,'');
    const pick=(r,...keys)=>{const want=keys.map(hn),k=Object.keys(r).find(x=>want.includes(hn(x)));return k?String(r[k]??'').trim():'';};
    const pickLike=(r,re)=>{const k=Object.keys(r).find(x=>re.test(hn(x)));return k?String(r[k]??'').trim():'';};
    // Transaction type: only the exact values Home, Loan or Both Home and Loans (any capitalization). Anything else is reported.
    const txnFrom=v=>{const t=String(v||'').trim();if(!t)return '';return MockAPI.TRANSACTION_TYPES.find(x=>x.toLowerCase()===t.toLowerCase())||null;};
    const log=[];let made=0,skip=0,filled=0;
    for(const [i,r] of rows.entries()){const first=pick(r,'first name','firstname','first'),last=pick(r,'last name','lastname','last','surname'),full=pick(r,'name','full name'),name=[first,last].filter(Boolean).join(' ')||full;const email=pick(r,'email','email address');
      const dobRaw=pick(r,'date of birth','dob','birth date','birthday'),dm=dobRaw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/),dob=/^\d{4}-\d{2}-\d{2}$/.test(dobRaw)?dobRaw:dm?`${dm[3]}-${dm[1].padStart(2,'0')}-${dm[2].padStart(2,'0')}`:'';
      if(!name&&!email){skip++;log.push({state:'bad',text:`Row ${i+2}: skipped, no name or email.`});continue;}
      const type=MockAPI.LEAD_TYPES.find(t=>t.toLowerCase()===pick(r,'type','lead type').toLowerCase())||'Buyer',stage=MockAPI.LEAD_STATUSES.find(s=>s.toLowerCase()===pick(r,'stage','status').toLowerCase())||'New';
      const fu=pick(r,'follow-up date','follow up','next follow-up','followup'),txRaw=pick(r,'transaction type','transaction','transaction types','type of transaction','txn type','txn')||pickLike(r,/^tr[a-z]*ct?ions?(type)?$/),txn=txnFrom(txRaw);
      if(txn===null)log.push({state:'bad',text:`Row ${i+2} (${name||email}): Transaction type "${txRaw}" is not one of Home, Loan or Both Home and Loans, so it was left blank.`});
      const csRaw=pick(r,'credit score','fico','fico score','credit score (last known)').replace(/[^\d]/g,''),csDateRaw=pick(r,'score as of','credit score date','score date'),csm=csDateRaw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/),csDate=/^\d{4}-\d{2}-\d{2}$/.test(csDateRaw)?csDateRaw:csm?`${csm[3]}-${csm[1].padStart(2,'0')}-${csm[2].padStart(2,'0')}`:'';
      const res=await MockAPI.createLead({...(first||last?{firstName:first,lastName:last}:{name:full}),middleName:pick(r,'middle name','middlename','middle','middle initial'),spouseId:(()=>{const sn=pick(r,'spouse','spouse name','spouse full name','partner').toLowerCase().replace(/\s+/g,' ');if(!sn)return '';const hits=crmAll().filter(x=>[crmLeadLabel(x),x.name].some(n=>String(n||'').toLowerCase().replace(/\s+/g,' ')===sn));return hits.length===1?hits[0].id:'';})(),dateOfBirth:dob,referredBy:pick(r,'referred by','referral','referrer'),creditScore:csRaw,creditScoreDate:csDate,email,phone:pick(r,'phone','phone number','mobile'),type,status:stage,source:pick(r,'source','lead source')||'import',tags:pick(r,'tags').split(/[;,]/),assignedTo:pick(r,'assigned to','agent'),nextFollowUp:/^\d{4}-\d{2}-\d{2}$/.test(fu)?fu:'',transactionType:txn||'',message:pick(r,'notes','note','message'),imported:true},{refresh:false});
      if(res&&res.ok!==false){made++;}
      else if(res&&res.duplicateId){
        // Already in the CRM: fill in what that lead is missing from this row, never overwrite what is there.
        const old=crmAll().find(x=>x.id===res.duplicateId)||{},patch={};
        if(txn&&!old.transactionType)patch.transactionType=txn;
        const mid=pick(r,'middle name','middlename','middle','middle initial');if(mid&&!old.middleName)patch.middleName=mid;
        if(dob&&!old.dateOfBirth)patch.dateOfBirth=dob;
        const ph=pick(r,'phone','phone number','mobile');if(ph&&!old.phone)patch.phone=ph;
        const rb=pick(r,'referred by','referral','referrer');if(rb&&!old.referredBy)patch.referredBy=rb;
        if(csRaw&&old.creditScore==null){patch.creditScore=csRaw;if(csDate)patch.creditScoreDate=csDate;}
        if(Object.keys(patch).length){const up=await MockAPI.updateLead(res.duplicateId,patch);if(up&&up.ok!==false)filled++;else{skip++;log.push({state:'bad',text:`Row ${i+2} (${name||email}): already in the CRM; could not fill in ${Object.keys(patch).join(', ')}: ${up?.error||'failed'}.`});}}
        else skip++;}
      else{skip++;log.push({state:'bad',text:`Row ${i+2} (${name||email}): ${res?.error||'failed'}.`});}
      C.imports=[{state:'wait',text:`Importing… ${i+1} of ${rows.length}`},...log];paintAdm();}
    await MockAPI.refreshCrm();
    C.imports=[{state:'ok',text:`Imported ${made} new contact${made===1?'':'s'}${filled?`, filled in missing details on ${filled} contact${filled===1?'':'s'} already in the CRM`:''}${skip?`, ${skip} unchanged or skipped`:''}.`},...log];C.view='list';paintAdm();}

  /* Drag cards between pipeline columns. */
  if(!window.__crmDnD){window.__crmDnD=true;
    document.addEventListener('dragstart',e=>{const c=e.target.closest?.('[data-crm-card]');if(!c)return;e.dataTransfer.setData('text/plain',c.dataset.crmCard);e.dataTransfer.effectAllowed='move';c.classList.add('dragging');});
    document.addEventListener('dragend',e=>{e.target.closest?.('[data-crm-card]')?.classList.remove('dragging');document.querySelectorAll('.crm-col.over').forEach(x=>x.classList.remove('over'));});
    document.addEventListener('dragover',e=>{const col=e.target.closest?.('[data-crm-col]');if(!col)return;e.preventDefault();document.querySelectorAll('.crm-col.over').forEach(x=>x!==col&&x.classList.remove('over'));col.classList.add('over');});
    document.addEventListener('drop',e=>{const col=e.target.closest?.('[data-crm-col]');if(!col)return;e.preventDefault();col.classList.remove('over');const id=e.dataTransfer.getData('text/plain'),l=crmAll().find(x=>x.id===id);if(!l||l.status===col.dataset.crmCol)return;MockAPI.setLeadStatus(id,col.dataset.crmCol);paintAdm();feedback(`Moved ${l.name||'contact'} to ${col.dataset.crmCol}.`);});}

  /* The CRM lead for a user: the lead tied to the account, else the newest lead with the same email. */
  function userLead(u){const ls=MockAPI.getLeads(),em=String(u.email||'').toLowerCase();return ls.find(l=>l.userId!=null&&String(l.userId)===String(u.id))||ls.filter(l=>em&&String(l.email||'').toLowerCase()===em).sort((a,b)=>String(b.submittedAt||'').localeCompare(String(a.submittedAt||'')))[0]||null;}
  /* Accounts to review (Dec 29, 2026): a new website account that looks like an existing contact (same email, phone or
     name). Link it to the contact, or say it's someone else (then a new contact is made). Shown on Overview and Users. */
  const AM={rows:null,loading:false,at:0};
  function amLoad(){if(AM.loading||(AM.rows&&Date.now()-AM.at<60000))return;AM.loading=true;Promise.resolve(MockAPI.accountMatches?MockAPI.accountMatches():null).then(r=>{AM.loading=false;AM.at=Date.now();AM.rows=r&&r.ok?r.matches:[];if(['overview','users'].includes(A.tab)&&AM.rows.length)paint();}).catch(()=>{AM.loading=false;AM.rows=[];});}
  function amCard(){if(DataPorts.mode!=='database')return '';amLoad();const rows=AM.rows||[];if(!rows.length)return '';
    const on=m=>String(m||'').split(',').map(x=>({email:'same email',phone:'same phone',name:'same name'})[x]||x).join(', ');
    return `<section class="crm-panel am-card" aria-label="Accounts to review"><header><h3>Accounts to review <b class="am-n">${rows.length}</b></h3><span class="adm-muted">New website accounts that look like contacts you already have</span></header>
      <div class="am-list">${rows.map(m=>`<div class="am-row"><div class="am-side"><small>New account</small><b>${esc(m.user_name||'—')}</b><span>${esc(m.user_email||'')}</span><span>${esc(m.user_phone||'')}</span><small class="adm-muted">Joined ${esc(chDate(m.created_at))}</small></div>
        <div class="am-why"><span>${esc(on(m.match_on))}</span><i aria-hidden="true">⇄</i></div>
        <div class="am-side"><small>Existing contact</small><b><button type="button" class="adm-link" data-lead="${esc(m.lead_id)}">${esc(m.lead_name||m.lead_id)}</button></b><span>${esc(m.lead_email||'')}</span><span>${esc(m.lead_phone||'')}</span><small class="adm-muted">${esc([m.lead_type,m.lead_status].filter(Boolean).join(' · '))}</small></div>
        <div class="am-act"><button type="button" class="adm-btn" data-action="am-link" data-id="${esc(m.id)}">Link to this contact</button><button type="button" class="adm-mini" data-action="am-diff" data-id="${esc(m.id)}">Different person</button></div></div>`).join('')}</div></section>`;}
  if(!window.__amBound){window.__amBound=true;document.addEventListener('click',async e=>{const b=e.target.closest('[data-action="am-link"],[data-action="am-diff"]');if(!b)return;b.disabled=true;
    const r=await MockAPI.accountMatches({id:b.dataset.id,decision:b.dataset.action==='am-link'?'link':'different'});
    if(r&&r.ok){AM.rows=r.matches;AM.at=Date.now();feedback(b.dataset.action==='am-link'?'Linked: the account and the contact are now one record.':'Kept separate: a new contact was made for this account.');paint();}else{b.disabled=false;feedback((r&&r.error)||'Could not save.');}});}
  /* A user's saved homes, searches and alerts, for admins, with Delete on each (QA issue CHR-02, Dec 28, 2026). */
  const UA={id:null,data:null,busy:false};
  function uaLoad(id,remove){UA.busy=true;Promise.resolve(MockAPI.userActivity(id,remove)).then(r=>{UA.busy=false;UA.id=id;UA.data=r&&r.ok?r:{error:(r&&r.error)||'Could not load.'};if(A.tab==='users')paint();}).catch(()=>{UA.busy=false;});}
  function uaRow(u,cols){if(A.uaUser!==u.id)return '';if(UA.id!==u.id&&!UA.busy)uaLoad(u.id);const d=UA.id===u.id?UA.data:null;
    if(!d)return `<tr class="ua-row"><td colspan="${cols}"><p class="adm-muted">Loading…</p></td></tr>`;if(d.error)return `<tr class="ua-row"><td colspan="${cols}"><p class="adm-error">${esc(d.error)}</p></td></tr>`;
    const del=(kind,id)=>`<button type="button" class="adm-link danger" data-action="ua-del" data-user="${u.id}" data-kind="${kind}" data-id="${esc(id)}">Delete</button>`;
    const home=hid=>{const h=findHome(hid);return h?`<button type="button" class="adm-link" data-property="${h.id}">${esc(h.address||h.name)}</button> <small class="adm-muted">${usd(h.price)} · MLS #${esc(h.reference||'')}</small>`:`MLS # / home ${esc(hid)}`;};
    const crit=x=>[x.city||x.location||'',x.type||'',x.minPrice?'from '+usd(x.minPrice):'',x.maxPrice?'up to '+usd(x.maxPrice):'',x.minBeds?x.minBeds+'+ beds':'',x.frequency||''].filter(Boolean).join(' · ')||'Any home';
    const list=(t,items,f)=>`<div class="ua-col"><h4>${t} <small class="adm-muted">${items.length}</small></h4>${items.length?`<ul>${items.map(f).join('')}</ul>`:'<p class="adm-muted">None.</p>'}</div>`;
    return `<tr class="ua-row"><td colspan="${cols}"><div class="ua-grid">${list('Saved homes',d.favorites,x=>`<li>${home(x.home_id)} ${del('favorite',x.home_id)}</li>`)}${list('Saved searches',d.searches,x=>`<li>${esc(x.name||crit(x))} ${del('search',x.id)}</li>`)}${list('Listing alerts',d.alerts,x=>`<li>${esc(crit(x))} <small class="adm-muted">${x.active?'Active':'Paused'}</small> ${del('alert',x.id)}</li>`)}</div></td></tr>`;}
  // QA issue CHR-11 (Dec 28, 2026): an error goes away as soon as the visitor edits the form.
  if(!window.__authErrBound){window.__authErrBound=true;document.addEventListener('input',e=>{const f=e.target.closest&&e.target.closest('#studioAuthForm,#studioCodeForm');if(!f)return;const er=f.querySelector('.auth-error');if(er&&!er.hidden){er.hidden=true;er.textContent='';}});}
  /* QA issue CHR-14 (Dec 28, 2026): each admin section has its own address (#studio/admin/users, #studio/admin/tasks…),
     so a section can be bookmarked, shared or reloaded. The address follows the open section. */
  if(!window.__deepBound){window.__deepBound=true;let deepAt=0;
    const fromHash=()=>{const m=location.hash.match(/^#studio\/admin\/([a-z-]+)/);if(m&&ADM_TABS().some(t=>t[0]===m[1])&&A.tab!==m[1]){A.tab=m[1];deepAt=Date.now();setTimeout(()=>{if(state.route==='admin')paint();},50);}};
    window.addEventListener('hashchange',fromHash);
    setTimeout(()=>{fromHash();setInterval(()=>{if(state.route!=='admin'||!A.tab||Date.now()-deepAt<1500)return;const want='#studio/admin/'+A.tab;if(location.hash!==want)history.replaceState(null,'',want);},500);},0);}
  if(!window.__nbBound){window.__nbBound=true;window.addEventListener('sos-newbuilds',()=>{if(['new-construction','new-home-search'].includes(state.route))paint();});}
  if(!window.__uaBound){window.__uaBound=true;document.addEventListener('click',e=>{const b=e.target.closest('[data-action="ua-open"],[data-action="ua-del"]');if(!b)return;const id=Number(b.dataset.id||b.dataset.user);
    if(b.dataset.action==='ua-open'){A.uaUser=A.uaUser===id?null:id;UA.id=null;UA.data=null;paint();return;}
    if(!confirm('Delete this item from the buyer\u2019s account?'))return;uaLoad(Number(b.dataset.user),{kind:b.dataset.kind,id:b.dataset.id});});}
  function admUsers(){const me=MockAPI.currentUser(),q=A.userQ.toLowerCase(),ls=MockAPI.getUsers().filter(u=>(!q||(u.name+' '+u.email).toLowerCase().includes(q))&&(!A.userRole||u.role===A.userRole));
    return `<form class="adm-filters" id="admUserFilters"><label class="adm-search"><input name="userQ" value="${esc(A.userQ)}" placeholder="Search name or email…" aria-label="Search users"></label><select name="userRole" aria-label="Role"><option value="">All roles</option><option value="admin" ${A.userRole==='admin'?'selected':''}>Admins</option><option value="user" ${A.userRole==='user'?'selected':''}>Buyers</option></select><button type="button" class="adm-link" data-action="adm-export" data-coll="users">Export CSV</button></form>
      <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>User</th><th>Contact</th><th>Email status</th><th>Phone</th><th>Joined</th><th>Role</th><th title="Review pages this buyer can see, view only">Pages</th><th title="Saved homes, searches and alerts">Saves</th><th></th></tr></thead><tbody>${ls.map(u=>{const ld=userLead(u);return `<tr><td><div class="adm-home"><span class="hdr-avatar">${esc(initials(u.name))}</span><span><b>${esc(u.name)}${u.id===me?.id?' <small class="adm-muted">(you)</small>':''}</b><small>${esc(u.email)}</small></span></div></td><td data-sort="${esc(ld?ld.id:'')}">${ld?`<button type="button" class="adm-link" data-action="user-lead" data-id="${esc(ld.id)}" title="Open this contact in the CRM">${esc(ld.id)}</button><small class="adm-muted">${esc(ld.status||'')}</small>`:'<span class="adm-muted">No contact</span>'}</td><td>${u.emailVerified?'<span class="gr-st">Verified</span>':'<span class="gr-st skip">Unverified</span>'}</td><td>${esc(u.phone||'—')}</td><td>${esc(new Date(u.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}))}</td><td><select data-user-role="${u.id}" ${u.id===me?.id?'disabled':''} aria-label="Role for ${esc(u.name)}"><option value="user" ${u.role==='user'?'selected':''}>Buyer</option><option value="admin" ${u.role==='admin'?'selected':''}>Admin</option></select></td>${mpGrantCell(u)}<td><button type="button" class="adm-link" data-action="ua-open" data-id="${u.id}" aria-expanded="${A.uaUser===u.id}">${A.uaUser===u.id?'Hide':'View'}</button></td><td>${u.id===me?.id?'':`<button class="adm-link danger" data-action="adm-del-user" data-id="${u.id}">Remove</button>`}</td></tr>${mpGrantRow(u,9)}${uaRow(u,9)}`;}).join('')||'<tr><td colspan="9" class="adm-empty">No users match.</td></tr>'}</tbody></table></div>`;}
  /* ---------- Task list (admin only) ---------- */
  const taskToday=()=>MockAPI.localDay(new Date());
  const taskOverdue=t=>t.status!=='Done'&&t.dueDate&&t.dueDate<taskToday();
  /* Due today: not done, due date is today (Las Vegas time). */
  const taskDueToday=t=>t.status!=='Done'&&t.dueDate&&String(t.dueDate).slice(0,10)===taskToday();
  /* Due tomorrow: not done, due date is tomorrow (Las Vegas time). */
  const taskDueTomorrow=t=>t.status!=='Done'&&t.dueDate&&String(t.dueDate).slice(0,10)===MockAPI.localDay(new Date(new Date(taskToday()+'T12:00:00').getTime()+864e5));
  /* Priority boxes: open tasks of priority 1 or 2 that are due today. Shown on Overview and the Tasks page; a click opens that list. */
  const TASK_PRI_TODAY=[['p1today','1','Priority 1 due today'],['p2today','2','Priority 2 due today']];
  const taskPriToday=(t,p)=>taskDueToday(t)&&String(t.priority||'').trim()===p;
  /* Due filter: today, overdue (not done), the next 7 days from today, or no due date. */
  const taskDueMatch=(t,d)=>{if(!d)return true;const day=String(t.dueDate||'').slice(0,10),today=taskToday();if(d==='none')return !day;if(!day)return false;if(d==='today')return day===today;if(d==='tomorrow')return day===MockAPI.localDay(new Date(new Date(today+'T12:00:00').getTime()+864e5));if(d==='overdue')return taskOverdue(t);if(d==='week'){const end=MockAPI.localDay(new Date(Date.now()+7*864e5));return day>=today&&day<=end;}return true;};
  /* Open tasks missing a due date, a category or an owner. */
  const taskNo=(t,k)=>t.status!=='Done'&&!String(t[k]||'').trim();
  const taskStMatch=(t,st)=>st===''||(st==='open'?t.status!=='Done':st==='nodue'?taskNo(t,'dueDate'):st==='nocat'?taskNo(t,'category'):st==='noowner'?taskNo(t,'owner'):st==='overdue'?taskOverdue(t):st==='today'?taskDueToday(t):st==='tomorrow'?taskDueTomorrow(t):st==='p1today'?taskPriToday(t,'1'):st==='p2today'?taskPriToday(t,'2'):t.status===st);
  function taskPriBoxes(all){return `<div class="tk-pri-boxes">${TASK_PRI_TODAY.map(([st,p,label])=>{const ls=all.filter(t=>taskPriToday(t,p));const on=A.tab==='tasks'&&A.taskSt===st;return `<button type="button" class="tk-pri-box pri-${p}${ls.length?' has':''}${on?' on':''}" data-action="adm-task-jump" data-st="${on?'open':st}" aria-pressed="${on}" title="Open the list of ${esc(label.toLowerCase())}"><span>${esc(label)}</span><strong>${ls.length}</strong><small>${ls.length?esc(ls.slice(0,2).map(t=>t.task).join(' · '))+(ls.length>2?` · +${ls.length-2} more`:''):'Nothing due today'}</small></button>`;}).join('')}</div>`;}
  const taskDue=t=>{if(!t.dueDate)return '<span class="adm-muted">—</span>';const d=new Date(t.dueDate+'T12:00'),label=d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:d.getFullYear()===new Date().getFullYear()?undefined:'numeric'});if(t.status==='Done')return esc(label);if(taskOverdue(t))return `<span class="tk-due late">${esc(label)}<small>Overdue</small></span>`;if(t.dueDate===taskToday())return `<span class="tk-due today">${esc(label)}<small>Today</small></span>`;return esc(label);};
  const slug=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
  /* Running notes: shown read-only in the list (newest first), with a box to add one; edited in the task's Edit form. */
  const noteWhen=iso=>{const d=new Date(iso);if(isNaN(d))return '';const o={timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'};if(d.getFullYear()!==new Date().getFullYear())o.year='numeric';return d.toLocaleString('en-US',o);};
  const noteMeta=n=>`${esc(noteWhen(n.at))}${n.by?' · '+esc(n.by):''}${n.editedAt?` · <span title="Edited ${esc(noteWhen(n.editedAt))}${n.editedBy?' by '+esc(n.editedBy):''}">edited</span>`:''}`;
  function taskNotesCell(t){const ns=[...(t.runningNotes||[])].reverse(),show=ns.slice(0,3);
    return `${show.map(n=>`<p class="tk-note"><time datetime="${esc(n.at)}">${noteMeta(n)}</time><span>${esc(n.text)}</span></p>`).join('')}${ns.length>3?`<button type="button" class="adm-link tk-note-more" data-action="adm-task-edit" data-id="${esc(t.id)}">+${ns.length-3} earlier · open Edit to see all</button>`:''}<form class="tk-note-add" data-task="${esc(t.id)}"><input name="note" maxlength="2000" placeholder="Add a note…" aria-label="Add a running note to ${esc(t.task)}" autocomplete="off"><button class="adm-mini" type="submit">Add</button></form>`;}
  function taskNotesEdit(t){const ns=t.runningNotes||[];
    return `<fieldset class="tk-notes-edit"><legend>Running Notes</legend>${ns.length?ns.map(n=>`<label class="tk-note-edit"><span>${noteMeta(n)}</span><textarea name="note:${esc(n.id)}" rows="2" maxlength="2000" data-autogrow>${esc(n.text)}</textarea></label>`).join(''):'<p class="adm-muted">No notes yet.</p>'}
      <label class="tk-note-edit"><span>New note (saved with today’s date and time)</span><textarea name="newNote" rows="2" maxlength="2000" data-autogrow placeholder="Type a note…"></textarea></label>${ns.length?'<small class="adm-muted">Change a note’s text to edit it; clear it to delete it. Each note keeps the date and time it was first entered.</small>':''}</fieldset>`;}
  /* The task editor sits in a table row as wide as the whole table. Keep it the width of the visible area and
     pinned to its left edge, and bring the table back to its left edge, so opening a task never hides its left side. */
  function taskFormFit(){const f=$('#admTaskForm'),w=f?.closest('.adm-table-wrap');if(!f||!w)return;w.scrollLeft=0;f.style.width=Math.max(320,w.clientWidth-32)+'px';}
  window.addEventListener('resize',()=>{if(A.tab==='tasks'&&A.taskEdit)taskFormFit();});
  const fmtDay=s=>{if(!s)return '';const d=new Date(s+'T12:00:00');return isNaN(d)?s:d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});};
  async function taskNoteAdd(f){const inp=f.elements.note,text=String(inp.value||'').trim();if(!text){inp.focus();return;}f.querySelector('button').disabled=true;const res=await MockAPI.taskNote('add',{id:f.dataset.task,text});if(!res||res.ok===false){f.querySelector('button').disabled=false;feedback(res&&res.error||'The database is not connected.');return;}paintAdm();feedback('Note added.');}
  const openTasks=()=>MockAPI.getTasks().filter(t=>t.status!=='Done');
  function taskLists(){const tasks=MockAPI.getTasks(),users=MockAPI.getUsers(),uniq=a=>[...new Set(a.map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    return {owners:uniq([...MockAPI.TASK_OWNERS,...users.filter(u=>u.role==='admin').map(u=>u.name),...tasks.map(t=>t.owner)]),cats:MockAPI.TASK_CATEGORIES};}
  /* A small formatted-text box: toolbar + editable area + hidden field that the form saves. */
  const RT_BTNS=[['bold','<b>B</b>','Bold (Ctrl+B)'],['italic','<i>I</i>','Italic (Ctrl+I)'],['underline','<u>U</u>','Underline (Ctrl+U)'],['|'],
    ['insertUnorderedList','• List','Bulleted list'],['insertOrderedList','1. List','Numbered list'],['outdent','⇤','Move the point left (Shift+Tab)'],['indent','⇥','Move the point right, under the one above (Tab)'],['|'],['removeFormat','Clear','Remove bold, italic and underline']];
  function richEditor(name,value,labelId,ph){return `<div class="rt-wrap"><div class="rt-bar" role="toolbar" aria-label="Text formatting">${RT_BTNS.map(([c,l,tip])=>c==='|'?'<span class="rt-sep"></span>':`<button type="button" class="rt-btn" data-rt="${c}" title="${tip}" aria-label="${tip}">${l}</button>`).join('')}</div>
    <div class="rt-body"><div class="rt-line" aria-hidden="true"></div><div class="rt-edit" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="${labelId}" data-ph="${esc(ph)}">${richHTML(value)}</div></div><input type="hidden" name="${name}" value="${esc(value)}"></div>`;}
  function taskForm(t){const isNew=!t.id,L=taskLists(),opt=(list,v)=>list.map(o=>`<option ${o===v?'selected':''}>${esc(o)}</option>`).join('');
    return `<tr class="adm-edit-row"><td colspan="12"><form class="adm-edit" id="admTaskForm" data-id="${esc(t.id||'')}"><fieldset><legend class="tk-legend"><span>${isNew?(t.copyOf?'New task (copied from “'+esc(t.copyOf)+'”)':'New task'):'Edit task'}</span><span class="tk-head-acts"><button class="studio-btn" type="submit">${isNew?'Add task':'Save task'}</button><button type="button" class="studio-btn secondary" data-action="adm-task-edit" data-id="">Cancel</button><span class="tk-autosave tk-autosave-top" aria-hidden="true"></span></span></legend>${A.taskFrom?(()=>{const ld=crmAll().find(x=>x.id===A.taskFrom);return `<p class="tk-from"><button type="button" class="adm-link" data-action="adm-task-edit" data-id="">← Back to ${esc(ld?(ld.name||[ld.firstName,ld.lastName].filter(Boolean).join(' ')):'the contact')}</button></p>`;})():''}
      <div class="adm-edit-grid tk-grid">${field('task','Task',`<input required maxlength="500" value="${esc(t.task||'')}" placeholder="What needs to be done?">`)}
        <div class="studio-field rt-field"><span id="tkDescLbl">Task Description</span>${richEditor('description',t.description||'','tkDescLbl','Details, steps, links or notes (optional)')}</div>
        ${field('owner','Owner',`<select><option value="">—</option>${opt(MockAPI.dd('task.owner',t.owner),t.owner||'')}</select>`)}
        ${field('subOwner','Sub-Owner',`<select><option value="">—</option>${opt(MockAPI.dd('task.subOwner',t.subOwner),t.subOwner||'')}</select>`)}
        ${field('priority','Priority (1 = most urgent)',`<select>${opt(MockAPI.dd('task.priority',t.priority),t.priority||(MockAPI.TASK_PRIORITIES.includes('3')?'3':MockAPI.TASK_PRIORITIES[0]))}</select>`)}
        ${field('frequency','Frequency',`<select>${opt(MockAPI.TASK_FREQUENCIES,t.frequency||'One-time')}</select>`)}
        ${field('status','Status',`<select>${opt(MockAPI.dd('task.status',t.status),t.status||MockAPI.TASK_STATUSES[0])}</select>`)}
        ${field('dueDate','Due date',`<input type="date" value="${esc(t.dueDate||'')}"><small class="adm-muted tk-repeat-hint">Repeating tasks need a due date (today if left empty). The name gets the period added, e.g. “— Dec 2026”, and marking it Done adds the next one.</small>`)}
        ${field('category','Category',`<select><option value="">—</option>${opt(MockAPI.dd('task.category',t.category),t.category||'')}</select>`)}
        ${field('leadId','Contact',`<select><option value="">Not linked to a contact</option>${(MockAPI.getLeads()||[]).filter(l=>!l.archived||l.id===t.leadId).sort((a,b)=>String(a.name||a.email).localeCompare(String(b.name||b.email))).map(l=>`<option value="${esc(l.id)}" ${l.id===t.leadId?'selected':''}>${esc(l.name||l.email||l.id)}${l.name&&l.email?' · '+esc(l.email):''}${l.contactType==='Client'?' · Client':''}</option>`).join('')}</select>`)}</div></fieldset>
      ${taskNotesEdit(t)}${isNew?'':taskHistory(t)}
      <div class="adm-edit-actions"><button class="studio-btn" type="submit">${isNew?'Add task':'Save task'}</button><button type="button" class="studio-btn secondary" data-action="adm-task-edit" data-id="">Cancel</button>${isNew?'':`<button type="button" class="adm-link danger" data-action="adm-task-del" data-id="${esc(t.id)}">Delete task</button>`}</div></form></td></tr>`;}
  /* Recently deleted tasks: kept 30 days, restore puts a task back as it was. */
  function taskTrashPanel(){const ls=MockAPI.getDeletedTasks(),dt=x=>{const d=new Date(x);return isNaN(d)?'':d.toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});};
    return `<section class="adm-panel tk-trash"><header><h3>Recently deleted tasks</h3><small class="adm-muted">Kept for 30 days after they are deleted, then removed for good.</small><button type="button" class="adm-link" data-action="task-trash">Close</button></header>
      ${ls.length?`<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Task</th><th>Status</th><th>Due</th><th>Owner</th><th>Category</th><th>Deleted by</th><th>Deleted</th><th></th></tr></thead><tbody>${ls.map(x=>`<tr><td><b>${esc(x.task)}</b></td><td>${esc(x.status||'—')}</td><td data-sort="${esc(x.dueDate||'')}">${x.dueDate?esc(fmtDate(x.dueDate)):'—'}</td><td>${esc(x.owner||'—')}</td><td>${esc(x.category||'—')}</td><td>${esc(x.deletedBy||'—')}</td><td data-sort="${esc(x.deletedAt)}">${esc(dt(x.deletedAt))}</td><td><button type="button" class="adm-mini" data-action="task-restore" data-id="${esc(x.id)}">Restore</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="adm-muted">No tasks were deleted in the last 30 days.</p>'}</section>`;}
  /* A task's history from the audit log: created, edited (what changed), notes, deleted and restored. */
  function taskHistory(t){const ls=(MockAPI.getTaskAudit()||[]).filter(a=>String(a.target||'').startsWith(t.id+' ')).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
    const what={'task.create':'Created','task.edit':'Edited','task.delete':'Deleted','task.restore':'Restored','task.note.add':'Note added','task.note.edit':'Note edited','task.note.delete':'Note deleted'};
    const when=x=>{const d=new Date(x);return isNaN(d)?'':d.toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});};
    return `<details class="tk-history"><summary>History${ls.length?` (${ls.length})`:''}</summary>${ls.length?`<ul>${ls.map(a=>`<li><b>${esc(what[a.action]||a.action)}</b> · ${esc(when(a.created_at))} · ${esc(a.actor||'')}${a.old_value?`<small>Before: ${esc(a.old_value)}</small>`:''}${a.new_value?`<small>${a.action==='task.edit'?'After: ':''}${esc(a.new_value)}</small>`:''}</li>`).join('')}</ul>`:'<p class="adm-muted">Changes are recorded from Dec 17, 2026 on.</p>'}</details>`;}
  /* Group by category: one header row per category in the fixed category order, then tasks with no or unknown category. Empty groups are left out. */
  function taskGroups(ls,row){const order=[...MockAPI.TASK_CATEGORIES],groups=new Map(order.map(c=>[c,[]])),none=[];
    ls.forEach(t=>{if(groups.has(t.category))groups.get(t.category).push(t);else none.push(t);});
    const list=[...groups.entries(),['No category',none]].filter(([,ts])=>ts.length);
    return list.map(([name,ts])=>{const shut=A.taskShut.has(name),late=ts.filter(taskOverdue).length,open=ts.filter(t=>t.status!=='Done').length;
      return `<tr class="tk-group${shut?' shut':''}"><td colspan="12"><button type="button" data-action="adm-task-group" data-group="${esc(name)}" aria-expanded="${!shut}"><span class="tk-caret" aria-hidden="true">▾</span><b>${esc(name)}</b><small>${ts.length} ${ts.length===1?'task':'tasks'} · ${open} open${late?` · <em>${late} overdue</em>`:''}</small></button></td></tr>${shut?'':ts.map(row).join('')}`;}).join('');}
  /* ---------- Tasks board ----------
     Columns by due date (Overdue, Today, Tomorrow, Rest of this week, Rest of this month, Later, No due date),
     category, priority, status or owner. Drag a card to another column to change that field; click it to open. */
  const TB_BY=[['due','Due date'],['category','Category'],['priority','Priority'],['status','Status'],['owner','Owner']];
  const tbDay=(d,n)=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+n);return x.toISOString().slice(0,10);};
  function tbRanges(){const today=taskToday(),tom=tbDay(today,1),dow=new Date(today+'T12:00:00').getDay(),weekEnd=tbDay(today,(7-dow)%7),
      monthEnd=(()=>{const x=new Date(today+'T12:00:00');return new Date(x.getFullYear(),x.getMonth()+1,0,12).toISOString().slice(0,10);})(),nextMonth=tbDay(monthEnd,1);
    return [['overdue','Overdue',t=>t.dueDate&&t.dueDate<today&&t.status!=='Done',null,'#dc2626'],['today','Today',t=>t.dueDate===today,today,'#2563eb'],['tomorrow','Tomorrow',t=>t.dueDate===tom,tom,'#7c3aed'],
      ['week','Rest of this week',t=>t.dueDate>tom&&t.dueDate<=weekEnd,weekEnd>tom?weekEnd:null,'#0891b2'],['month','Rest of this month',t=>t.dueDate>(weekEnd>tom?weekEnd:tom)&&t.dueDate<=monthEnd,monthEnd>(weekEnd>tom?weekEnd:tom)?monthEnd:null,'#16a34a'],
      ['later','Later',t=>t.dueDate>monthEnd,nextMonth,'#a16207'],['none','No due date',t=>!t.dueDate,'','#6b7280']].map(([k,l,fn,set,color])=>({k,l,fn:t=>!!fn(t),set,color,
      hint:k==='week'&&set?'Due '+crmDate(set):k==='month'&&set?'Due '+crmDate(set):k==='later'?'Due '+crmDate(set)+' or later':''}));}
  function taskBoard(ls,all,editing,L,leadOf){const by=A.taskBoardBy||'due',PRI=MockAPI.TASK_PRIORITIES,ST=MockAPI.TASK_STATUSES;
    let cols;if(by==='due'){const R=tbRanges();cols=R.map(r=>({key:r.k,label:r.l,color:r.color,drop:r.set,hint:r.hint,tasks:ls.filter(t=>r.k==='overdue'?r.fn(t):r.k!=='overdue'&&!(t.dueDate&&t.dueDate<taskToday()&&t.status!=='Done')&&r.fn(t))}));}
    else{const vals=by==='category'?L.cats:by==='priority'?PRI:by==='status'?ST:L.owners,field=by;
      cols=[...vals.map(v=>({key:v,label:by==='priority'?'Priority '+v:v,drop:v,tasks:ls.filter(t=>t[field]===v)})),...(by==='category'||by==='owner'?[{key:'',label:by==='category'?'No category':'No owner',drop:'',tasks:ls.filter(t=>!t[field]||!vals.includes(t[field]))}]:[])];
      const COL={priority:{1:'#dc2626',2:'#ea580c',3:'#ca8a04',4:'#2563eb',5:'#6b7280'},status:{'Not started':'#6b7280','In progress':'#2563eb','Waiting':'#ca8a04','Done':'#16a34a'}}[by]||{};cols.forEach(c=>c.color=COL[c.key]||'#c9a24e');}
    const order=(a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999')||PRI.indexOf(a.priority)-PRI.indexOf(b.priority);
    const card=t=>{const ld=leadOf(t),d=richText(t.description||'').replace(/\s+/g,' ').trim();return `<article class="crm-card tb-card${t.status==='Done'?' tk-done':''}" draggable="true" data-tb-card="${esc(t.id)}">
      <button type="button" class="crm-name" data-action="adm-task-edit" data-id="${esc(t.id)}" title="Open this task"><b>${esc(t.task)}</b>${d?`<small>${esc(d.slice(0,90))}${d.length>90?'…':''}</small>`:''}</button>
      <div class="crm-card-row"><span class="tk-pri pri-${slug(t.priority)}">P${esc(t.priority)}</span>${by!=='due'||!t.dueDate?`<span class="tb-due">${taskDue(t)}</span>`:`<span class="tb-due">${taskDue(t)}</span>`}${t.category&&by!=='category'?`<span class="tb-chip">${esc(t.category)}</span>`:''}</div>
      <div class="tb-meta">${by!=='owner'?`<span>${esc(t.owner||'No owner')}</span>`:''}${ld?`<button type="button" class="tk-lead" data-action="crm-open-task-lead" data-id="${esc(t.leadId)}" title="Open this contact"><span>${ld.contactType==='Client'?'Client':crmInEscrow(ld)?'In escrow':'Lead'}</span>${esc(ld.name||ld.email)}</button>`:''}</div>
      ${by!=='status'?`<select class="adm-lead-st tk-st-${slug(t.status)}" data-task-status="${esc(t.id)}" aria-label="Status for ${esc(t.task)}">${ST.map(s=>`<option ${s===t.status?'selected':''}>${s}</option>`).join('')}</select>`:''}</article>`;};
    const cur=editing||(A.taskEdit&&A.taskEdit!=='new'?all.find(t=>t.id===A.taskEdit):null);
    return `<div class="tb-bar"><label>Group by <select data-tb-by aria-label="Group the board by">${TB_BY.map(([v,l])=>`<option value="${v}" ${by===v?'selected':''}>${l}</option>`).join('')}</select></label><span class="adm-muted">Drag a card to another column to change its ${TB_BY.find(x=>x[0]===by)[1].toLowerCase()}. Click a card to open it.</span></div>
      ${cur?`<div class="adm-table-wrap tb-form"><table class="adm-table tk-table"><tbody>${taskForm(cur)}</tbody></table></div>`:''}
      <div class="crm-board tb-board">${cols.map(c=>`<section class="crm-col${c.drop==null?' no-drop':''}" ${c.drop!=null?`data-tb-col="${esc(c.drop)}"`:''} aria-label="${esc(c.label)}"><header><span class="crm-dot" style="background:${c.color}"></span><h3>${esc(c.label)}</h3><b>${c.tasks.length}</b></header>${c.hint?`<p class="tb-hint">${esc(c.hint)}</p>`:''}
        <div class="crm-col-body">${c.tasks.sort(order).map(card).join('')||`<p class="crm-empty">${c.drop==null&&c.key==='overdue'?'Nothing overdue':'No tasks'}</p>`}</div></section>`).join('')}</div>`;}
  /* Drag and drop on the tasks board. */
  document.addEventListener('dragstart',e=>{const c=e.target.closest?.('[data-tb-card]');if(!c)return;e.dataTransfer.setData('text/x-task',c.dataset.tbCard);e.dataTransfer.setData('text/plain',c.dataset.tbCard);e.dataTransfer.effectAllowed='move';c.classList.add('dragging');});
  document.addEventListener('dragend',e=>{e.target.closest?.('[data-tb-card]')?.classList.remove('dragging');document.querySelectorAll('.tb-board .crm-col.over').forEach(x=>x.classList.remove('over'));});
  document.addEventListener('dragover',e=>{const col=e.target.closest?.('.tb-board [data-tb-col]');if(!col)return;e.preventDefault();document.querySelectorAll('.tb-board .crm-col.over').forEach(x=>x!==col&&x.classList.remove('over'));col.classList.add('over');});
  document.addEventListener('drop',async e=>{const col=e.target.closest?.('.tb-board [data-tb-col]');if(!col)return;e.preventDefault();col.classList.remove('over');
    const id=e.dataTransfer.getData('text/x-task')||e.dataTransfer.getData('text/plain'),t=MockAPI.getTasks().find(x=>x.id===id);if(!t)return;
    const by=A.taskBoardBy||'due',field={due:'dueDate',category:'category',priority:'priority',status:'status',owner:'owner'}[by],val=col.dataset.tbCol;
    if(String(t[field]||'')===val)return;const res=await MockAPI.patchTask(t,{[field]:val});
    if(res&&res.ok===false){feedback(res.error||'Not saved.');return;}paintAdm();
    feedback(`“${t.task}”: ${by==='due'?(val?'due '+crmDate(val):'no due date'):`${TB_BY.find(x=>x[0]===by)[1].toLowerCase()} ${val||'cleared'}`}.`);});
  document.addEventListener('change',e=>{const s=e.target.closest?.('[data-tb-by]');if(!s)return;A.taskBoardBy=s.value;try{localStorage.setItem('sosTaskBoardBy',s.value);}catch{}paintAdm();});

  function admTasks(){const all=MockAPI.getTasks(),q=A.taskQ.toLowerCase(),L=taskLists(),me=MockAPI.currentUser();
    const leadOf=t=>t.leadId?(MockAPI.getLeads()||[]).find(l=>l.id===t.leadId):null;
    const ls=all.filter(t=>(!q||[t.task,richText(t.description),t.owner,t.subOwner,t.category,leadOf(t)?.name,leadOf(t)?.email].join(' ').toLowerCase().includes(q))&&(!A.taskLead||(A.taskLead==='linked'?!!t.leadId:A.taskLead==='none'?!t.leadId:t.leadId===A.taskLead))&&taskStMatch(t,A.taskSt)&&taskDueMatch(t,A.taskDue)&&fMatch(A.taskPri,t.priority)&&fMatch(A.taskOwner,t.owner)&&fMatch(A.taskCat,t.category))
      .sort((a,b)=>(a.status==='Done')-(b.status==='Done')||(a.dueDate||'9999').localeCompare(b.dueDate||'9999')||MockAPI.TASK_PRIORITIES.indexOf(a.priority)-MockAPI.TASK_PRIORITIES.indexOf(b.priority));
    const sel=(name,label,list,extra='')=>`<select name="${name}" aria-label="${label}">${extra}${list.map(([v,l])=>`<option value="${esc(v)}" ${A[name]===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
    const counts=[['open','Open',all.filter(t=>t.status!=='Done').length],['overdue','Overdue',all.filter(taskOverdue).length],['today','Due today',all.filter(taskDueToday).length],['tomorrow','Due tomorrow',all.filter(taskDueTomorrow).length],...MockAPI.TASK_STATUSES.map(s=>[s,s,all.filter(t=>t.status===s).length]),['nodue','No due date',all.filter(t=>taskNo(t,'dueDate')).length],['nocat','No category',all.filter(t=>taskNo(t,'category')).length],['noowner','No owner',all.filter(t=>taskNo(t,'owner')).length]];
    const editing=A.taskEdit==='new'?(A.taskCopy||{owner:me?.name||'',priority:'3',frequency:'One-time',status:'Not started'}):null;
    const taskRow=t=>{const open=A.taskEdit===t.id;return `<tr class="${open?'is-editing':''}${t.status==='Done'?' tk-done':''}"><td class="tk-name"><button type="button" class="tk-name-btn" data-action="adm-task-edit" data-id="${open?'':esc(t.id)}" title="${open?'Close the editor':'Edit this task'}" aria-expanded="${open}"><b>${esc(t.task)}</b></button></td><td class="tk-desc">${t.description?`<div class="rt-view" title="${esc(richText(t.description).slice(0,600))}">${richHTML(t.description)}</div>`:'<span class="adm-muted">—</span>'}</td><td class="tk-notes">${taskNotesCell(t)}</td><td>${esc(t.owner||'—')}</td><td>${esc(t.subOwner||'—')}</td><td><span class="tk-pri pri-${slug(t.priority)}">${esc(t.priority)}</span></td><td>${esc(t.frequency)}</td>
        <td><select class="adm-lead-st tk-st-${slug(t.status)}" data-task-status="${esc(t.id)}" aria-label="Status for ${esc(t.task)}">${MockAPI.TASK_STATUSES.map(s=>`<option ${s===t.status?'selected':''}>${s}</option>`).join('')}</select></td>
        <td data-sort="${esc(t.dueDate||'')}">${taskDue(t)}</td><td>${esc(t.category||'—')}</td><td data-sort="${esc(String(leadOf(t)?.name||'').toLowerCase())}">${leadOf(t)?`<button type="button" class="tk-lead" data-action="crm-open-task-lead" data-id="${esc(t.leadId)}" title="Open this contact in the CRM"><span>${leadOf(t).contactType==='Client'?'Client':crmInEscrow(leadOf(t))?'In escrow':'Lead'}</span>${esc(leadOf(t).name||leadOf(t).email)}</button>`:'<span class="adm-muted">—</span>'}</td><td class="adm-edit-col"><button type="button" class="adm-mini" data-action="adm-task-edit" data-id="${open?'':esc(t.id)}">${open?'Close':'Edit'}</button> <button type="button" class="adm-mini" data-action="adm-task-copy" data-id="${esc(t.id)}" title="Start a new task with this task's details">Copy</button></td></tr>${open?taskForm(t):''}`;};
    return `${taskPriBoxes(all)}<form class="adm-filters ${A.tmFilters?'tm-fopen':''}" id="admTaskFilters"><label class="adm-search"><input name="taskQ" value="${esc(A.taskQ)}" placeholder="Search task, description, owner, contact…" aria-label="Search tasks"></label><button type="button" class="tm-ftoggle" data-action="tm-filters" aria-expanded="${!!A.tmFilters}">${A.tmFilters?'Hide filters':'Filters'}${[A.taskDue,A.taskPri,A.taskOwner,A.taskCat,A.taskLead].filter(Boolean).length?` · ${[A.taskDue,A.taskPri,A.taskOwner,A.taskCat,A.taskLead].filter(Boolean).length}`:''}</button>
      ${sel('taskSt','Status',[['','Any status'],['open','Open (not done)'],['today','Due today'],['tomorrow','Due tomorrow'],...TASK_PRI_TODAY.map(([st,,label])=>[st,label]),['overdue','Overdue'],...MockAPI.TASK_STATUSES.map(s=>[s,s]),['nodue','No due date (open)'],['nocat','No category (open)'],['noowner','No owner (open)']])}
      ${sel('taskDue','Due date',[['','Any due date'],['today','Today'],['tomorrow','Tomorrow'],['overdue','Overdue'],['week','Next 7 days'],['none','No due date']])}
      ${sel('taskPri','Priority',[['','Any priority'],...MockAPI.TASK_PRIORITIES.map(s=>[s,'Priority '+s]),[BLANK,'(Blank)']])}
      ${sel('taskOwner','Owner',[['','Any owner'],...L.owners.map(s=>[s,s]),[BLANK,'(Blank)']])}
      ${sel('taskCat','Category',[['','Any category'],...L.cats.map(s=>[s,s]),[BLANK,'(Blank)']])}
      ${sel('taskLead','Contact',[['','Any contact'],['linked','Linked to a contact'],['none','Not linked'],...[...new Set(all.map(t=>t.leadId).filter(Boolean))].map(id=>[id,'Contact: '+((MockAPI.getLeads()||[]).find(l=>l.id===id)?.name||id)])])}
      <div class="adm-range tk-view" role="group" aria-label="Task view">${[['full','Full view'],['group','Group by category'],['board','Board']].map(([v,l])=>`<button type="button" data-action="adm-task-view" data-view="${v}" class="${A.taskView===v?'on':''}" aria-pressed="${A.taskView===v}">${l}</button>`).join('')}</div>${A.taskView==='group'?`${foldBar('adm-task-fold')}`:''}<button type="button" class="adm-btn" data-action="adm-task-edit" data-id="new">+ Add task</button><button type="button" class="adm-link" data-action="im-open" data-kind="tasks">Import</button><button type="button" class="adm-link" data-action="adm-export" data-coll="tasks">Export CSV</button><button type="button" class="adm-link" data-action="task-trash" aria-expanded="${!!A.taskTrash}">Recently deleted${MockAPI.getDeletedTasks().length?` (${MockAPI.getDeletedTasks().length})`:''}</button></form>${imPanel('tasks')}${A.taskTrash?taskTrashPanel():''}
      <div class="adm-pipeline">${counts.map(([v,l,n])=>`<button data-action="adm-task-filter" data-st="${A.taskSt===v?'':esc(v)}" class="${A.taskSt===v?'on':''}${v==='overdue'&&n?' late':''}${v==='today'&&n?' today':''}${['nodue','nocat','noowner'].includes(v)?' miss':''}"><b>${n}</b>${esc(l)}</button>`).join('')}</div>
      ${A.taskView==='board'?taskBoard(ls,all,editing,L,leadOf):isPhone()?taskCards(ls,all,editing,leadOf):`<div class="adm-table-wrap"><table data-total="${all.length}" class="adm-table tk-table"><thead><tr><th>Task</th><th>Task Description</th><th>Running Notes</th><th>Owner</th><th>Sub-Owner</th><th>Priority</th><th>Frequency</th><th>Status</th><th>Due date</th><th>Category</th><th>Contact</th><th></th></tr></thead><tbody>
      ${editing?taskForm(editing):''}
      ${(A.taskView==='group'?taskGroups(ls,taskRow):ls.map(taskRow).join(''))||(editing?'':`<tr><td colspan="12" class="adm-empty">${all.length?'No tasks match these filters.':'No tasks yet. Use Add task to create the first one.'}</td></tr>`)}
      </tbody></table></div>`}<p class="adm-foot">${ls.length} of ${all.length} tasks · only admins can see or change this list.</p>`;}
  function admData(){const data=MockAPI.exportAll(),c=data[A.coll]||[];
    return `<div class="adm-db"><aside>${Object.entries(data).map(([k,v])=>`<button data-action="adm-coll" data-coll="${k}" class="${A.coll===k?'on':''}">${ICON.db}<span>${k}</span><b>${v.length}</b></button>`).join('')}${/^(qa\.|localhost$|127\.)/.test(location.hostname)?'<button class="adm-link danger" data-action="adm-reset-all">Reset database</button>':'<small class="adm-muted">Reset is off on the live site; use Backups to restore.</small>'}</aside>
      <section class="adm-panel"><header><h3><code>${esc(A.coll)}</code> · ${c.length} records</h3><div><button class="adm-mini" data-action="adm-export" data-coll="${esc(A.coll)}">Export CSV</button> <button class="adm-mini" data-action="adm-export-json" data-coll="${esc(A.coll)}">Export JSON</button></div></header>${/^(favorites|savedSearches|alerts)$/.test(A.coll)?'<p class="adm-muted">These are <b>your own</b> saves. To see or delete a buyer\u2019s saved homes, searches and alerts, open <b>Users</b> and click <b>View</b> under Saves.</p>':''}<p class="adm-muted">Read-only view. Passwords and sign-in codes are never sent to this page.</p><pre class="adm-json">${esc(JSON.stringify(c.slice(0,60),null,2))}${c.length>60?`\n… ${c.length-60} more`:''}</pre></section></div>`;}
  /* ---------- Assumable Listing for Review + Configuration (admin only) ---------- */
  const RV_STATUSES=['New','Posted','Posted automatically','Rejected','Unpublished','Off market'];
  const RV_TYPES=['Exact','Misspelling','Related term','Possible negative mention'];
  const RV_FIELDS=[['Public','Public remarks only'],['Agent','Agent remarks only'],['Both','Both remarks']];
  const EMAIL_STATUSES=['Queued','Draft created','Sent','Test draft created','Test sent','Failed','Not sent','No agent email','Do not contact'];
  const when=v=>v?new Date(v).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';
  const info=(text,label)=>`<span class="cfg-info" tabindex="0" role="button" aria-label="${esc(label||'More information')}: ${esc(text)}">ⓘ<span class="cfg-tip" role="tooltip">${esc(text)}</span></span>`;
  const verifiedDef=()=>MockAPI.flag('verified_definition')||DataPorts.verifiedDefinition();
  const homeByKey=k=>sourceHomes().find(h=>h.listingKey===k);
  /* Which remarks mention the assumable loan: Agent, Public or Both. */
  let rvIdx=null;const reviewByKey=k=>{const all=MockAPI.getReview()||[];if(!rvIdx||rvIdx.src!==all)rvIdx={src:all,m:new Map(all.map(r=>[r.listing_key,r]))};return rvIdx.m.get(k);};
  const rmkTag=f=>f?`<span class="rmk rmk-${esc(String(f).toLowerCase())}">${f==='Both'?'Both':f==='Agent'?'Agent':'Public'}</span>`:'<span class="adm-muted">—</span>';
  const cls=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
  function markTerm(snippet,term){const s=esc(snippet||'');if(!term)return s;const t=esc(term),i=s.toLowerCase().indexOf(t.toLowerCase());return i<0?s:s.slice(0,i)+'<mark>'+s.slice(i,i+t.length)+'</mark>'+s.slice(i+t.length);}
  function rvSummary(res,quiet){const t=new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
    if(!res||res.ok===false){A.rvLast=`Last run ${t}: ${res&&res.error||'failed'}`;feedback('Detection did not run: '+(res&&res.error||'the database is not connected.'));return;}
    const s=res.summary||{};A.rvLast=`Last run ${t}: ${s.scanned||0} listings checked · ${s.detected||0} new · ${s.emails||0} emails · ${s.errors||0} errors`;
    if(!quiet||s.detected||s.errors)feedback(s.errors?`Detection finished with ${s.errors} error${s.errors===1?'':'s'}. See Configuration → Automation errors.`:s.detected?`${s.detected} new assumable listing${s.detected===1?'':'s'} detected.`:'Detection finished. No new assumable listings.');}
  function rvRows(){if(MockAPI.reviewCounts&&MockAPI.reviewCounts()&&rvNeedArchive())setTimeout(rvLoadArchive,0);const q=A.rvQ.toLowerCase();return MockAPI.getReview().filter(r=>(!q||[r.listing_key,r.mls_number,r.address,r.city,r.agent_name,(homeByKey(r.listing_key)||{}).name].join(' ').toLowerCase().includes(q))&&(!A.rvSt||r.review_status===A.rvSt)&&(!A.rvType||r.match_type===A.rvType)&&(!A.rvField||r.matched_field===A.rvField)&&(!A.rvVer||(A.rvVer==='yes')===!!r.verified)&&(!A.rvMail||r.email_status===A.rvMail));}
  function rvRow(r){const h=homeByKey(r.listing_key),k=esc(r.listing_key),posted=r.review_status==='Posted'||r.review_status==='Posted automatically',off=r.review_status==='Off market',picked=A.rvPick.has(r.listing_key);
    const emailBtn=r.email_status==='Failed'?'Retry email':['Draft created','Sent','Test draft created','Test sent'].includes(r.email_status)?'Email again':'Email agent';
    const field=r.matched_field==='Both'?'Public and agent remarks':r.matched_field==='Agent'?'Agent remarks':'Public remarks';
    return `<tr class="${picked?'is-picked':''}"><td><input type="checkbox" data-rv-pick="${k}" ${picked?'checked':''} aria-label="Select ${esc(r.address||r.listing_key)}"></td>
      <td><div class="adm-home">${h&&h.image?`<img src="${esc(h.image)}" alt="">`:''}<span><b>${esc(h?h.name:(r.address||r.listing_key))}</b><small>MLS #${esc(r.mls_number||'—')} · ${k}</small><small>${esc(r.address||'')}</small><small>${r.list_price!=null?usd(r.list_price)+' · ':''}<span class="adm-st st-${esc(cls(r.mls_status))}">${esc(r.mls_status||'—')}</span></small></span></div></td>
      <td class="rv-date" data-sort="${esc(r.listing_date||'')}" title="Listing date in the MLS">${r.listing_date?esc(new Date(r.listing_date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})):r.listing_date===''?'<span class="adm-muted" title="The MLS has no listing date for this home">—</span>':'<span class="adm-muted" title="Being looked up in the MLS">…</span>'}</td>
      <td class="rv-date" data-sort="${esc(r.first_detected_at||'')}" title="When this site first found the listing">${esc(when(r.first_detected_at))}</td>
      <td class="rv-match"><span class="rv-type t-${esc(cls(r.match_type))}">${esc(r.match_type)}</span><q>${markTerm(r.matched_snippet,r.matched_term)}</q>${r.keyword_removed?'<small class="rv-warn">The keyword has been removed from the remarks since detection.</small>':''}</td>
      <td class="rv-field" title="${esc(field)}">${rmkTag(r.matched_field)}</td>
      <td><span class="rv-st s-${esc(cls(r.review_status))}">${esc(r.review_status)}</span>${r.reject_reason?`<small class="adm-muted">${esc(r.reject_reason)}</small>`:''}${r.reviewed_by?`<small class="adm-muted">${esc(r.reviewed_by)} · ${esc(when(r.reviewed_at))}</small>`:''}</td>
      <td><label class="cfg-switch"><input type="checkbox" role="switch" data-rv-verify="${k}" ${r.verified?'checked':''} aria-label="Verified for ${esc(r.address||r.listing_key)}"><span></span><b>${r.verified?'On':'Off'}</b></label>${r.verified&&r.verified_by?`<small class="adm-muted">${esc(r.verified_by)} · ${esc(when(r.verified_at))}</small>`:''}</td>
      <td><span class="rv-mail m-${esc(cls(r.email_status))}">${esc(r.email_status)}</span><small class="adm-muted">${esc(r.agent_name||'')}${r.agent_email?' · '+esc(r.agent_email):''}</small>${r.email_sent_at?`<small class="adm-muted">${esc(when(r.email_sent_at))}</small>`:''}${r.email_error?`<small class="rv-warn">${esc(r.email_error)}</small>`:''}</td>
      <td class="rv-actions">${posted?`<button class="adm-mini" data-action="rv-op" data-op="unpublish" data-key="${k}">Unpublish</button>`:off?'':`<button class="adm-mini rv-go" data-action="rv-op" data-op="approve" data-key="${k}">Approve &amp; Post</button>`}${r.review_status!=='Rejected'?`<button class="adm-link danger" data-action="rv-op" data-op="reject" data-key="${k}">Reject</button>`:''}${r.agent_email&&r.email_status!=='Do not contact'?`<button class="adm-link" data-action="rv-op" data-op="email" data-key="${k}">${emailBtn}</button><button class="adm-link" data-action="rv-op" data-op="dnc" data-key="${k}">Do not contact</button>`:''}${h&&posted?`<button class="adm-link" data-property="${h.id}">View on site</button>`:''}</td></tr>`;}
  /* Next to "Pull latest data" at the top of every admin page: when the MLS feed was last pulled (Dec 24, 2026). */
  function pullStamp(){const f=(MockAPI.getFeed&&MockAPI.getFeed())||{},l=f.lastRun,at=l&&l.at||f.cachedAt;if(!at)return '<span class="adm-pull-at adm-muted">No pull yet</span>';
    const d=new Date(at),txt=isNaN(d)?String(at):d.toLocaleString('en-US',{month:'short',day:'numeric',year:d.getFullYear()===new Date().getFullYear()?undefined:'numeric',hour:'numeric',minute:'2-digit'});
    return l&&l.ok===false?`<span class="adm-pull-at rv-warn" title="${esc(l.error||'')}">Last pull failed: ${esc(txt)}</span>`:`<span class="adm-pull-at adm-muted" title="${esc(l&&l.summary?`${l.summary.scanned||0} listings checked · ${l.summary.detected||0} new`:'')}">Last pull: ${esc(txt)}</span>`;}
  function feedBar(){const f=MockAPI.getFeed()||{},l=f.lastRun;
    const last=!l?'No live pull yet.':l.ok?`Last pull ${esc(when(l.at))} (${esc(l.source||'')}): ${l.summary?.scanned||0} listings checked · ${l.summary?.detected||0} new.`:`Last pull ${esc(when(l.at))} failed: ${esc(l.error||'')}`;
    const cache=f.cachedAt?` Cached listings: ${Number(f.cachedHomes||0).toLocaleString()} homes as of ${esc(when(f.cachedAt))}.`:' No listing cache yet. Pull once to save the homes the website shows.';
    return `<div class="rv-feed ${f.configured?'':'off'}"><span><b>Live Trestle feed</b> · ${f.configured?esc(f.schedule||'Daily'):'Not connected yet. Pull now scans the mock feed.'}${f.privateRemarks?' · Agent remarks (VOW) on':''}</span><small class="${l&&!l.ok?'rv-warn':'adm-muted'}">${f.configured?last+cache:''}</small><button class="adm-mini" data-action="rv-pull">Pull latest data</button></div>`;}
  /* The loan details asked for when Verified is turned on in Assumable for review. All are required. */
  function rvVerifyForm(){const key=A.rvVerify,r=MockAPI.getReview().find(x=>x.listing_key===key);if(!r)return '';
    const st=DataPorts.remoteState||{},d=(st.assumable_data||[]).find(x=>x.listing_key===key)||{},pf=(st.custom_fields||[]).find(f=>String(f.name).toLowerCase()==='loan program');
    const prog=pf?((st.custom_values||[]).find(v=>v.listing_key===key&&v.field_id===pf.id)||{}).value||'':'',progs=[...new Set(['FHA','VA','USDA',prog].filter(Boolean))];
    const v=x=>x==null?'':esc(String(x)),rental=d.rental_restrictions&&d.rental_restrictions!=='Not known'?d.rental_restrictions:(d.interest_rate!=null?d.rental_restrictions||'':'');
    return `<div class="rv-modal-back" data-action="rv-verify-cancel"></div><form class="rv-modal" id="rvVerifyForm" data-key="${esc(key)}" role="dialog" aria-modal="true" aria-labelledby="rvVerifyTitle" novalidate>
      <h3 id="rvVerifyTitle">Verify the assumable loan</h3><p class="adm-muted">${esc(r.address||key)}${r.city?', '+esc(r.city):''}${r.mls_number?' · MLS '+esc(r.mls_number):''}</p>
      <p class="rv-modal-note">Fill in every field. Saving turns <b>Verified</b> on, and the listing can then be approved and posted.</p>
      <div class="rv-modal-grid">
        <label>Loan Program<select name="program" required><option value="">Choose…</option>${progs.map(o=>`<option ${o===prog?'selected':''}>${esc(o)}</option>`).join('')}</select></label>
        <label>Assumable Interest Rate (%)<input name="rate" type="number" min="0.001" max="20" step="0.001" inputmode="decimal" placeholder="2.875" value="${v(d.interest_rate)}" required></label>
        <label>Remaining Balance ($)<input name="balance" type="number" min="1" step="1" inputmode="numeric" placeholder="385000" value="${v(d.remaining_balance)}" required></label>
        <label>Down Payment Required ($)<input name="down" type="number" readonly tabindex="-1" class="is-calc" data-price="${v(r.list_price)}" value="${v(downCalc(r.list_price,d.remaining_balance))}"><small class="adm-muted">List price ${r.list_price?usd(r.list_price):'—'} − remaining balance</small></label>
        <label>Rental Restrictions<select name="rental" required><option value="">Choose…</option>${['Yes','No','Not known'].map(o=>`<option ${o===rental?'selected':''}>${o}</option>`).join('')}</select></label>
        <label>Monthly Payment, PITI ($)<input name="payment" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Optional" value="${v(d.monthly_payment)}"><small class="adm-muted">Seller’s actual payment, taxes &amp; insurance included</small></label>
        <label>Non-VA Buyers Accepted<select name="nonVa">${['Not known','Yes','No'].map(o=>`<option ${o===(d.non_va_buyers||'Not known')?'selected':''}>${o}</option>`).join('')}</select></label>
        <div class="rv-term"><span>Balance Loan Term</span>${termBoxes('term',d.balance_loan_term,true)}</div>
      </div><p class="auth-error" role="alert" hidden></p>
      <div class="rv-modal-foot"><button type="button" class="adm-link" data-action="rv-verify-cancel">Cancel</button><button class="studio-btn" type="submit">Save and mark Verified</button></div></form>`;}
  async function rvVerifySubmit(f){const key=f.dataset.key,err=$('.auth-error',f),el=f.elements,loan={program:el.program.value,rate:el.rate.value,balance:el.balance.value,down:String(downCalc(el.down.dataset.price,el.balance.value)),rental:el.rental.value,nonVa:el.nonVa?el.nonVa.value:'Not known',payment:el.payment?el.payment.value:'',term:termValue(f,'term')};
    const miss=[['program','Loan Program'],['rate','Assumable Interest Rate'],['balance','Remaining Balance'],['down','Down Payment Required'],['rental','Rental Restrictions'],['term','Balance Loan Term']].filter(([k])=>!String(loan[k]).trim());
    if(miss.length){err.hidden=false;err.textContent='Fill in: '+miss.map(m=>m[1]).join(', ')+(miss.some(m=>m[0]==='down')?' (it is list price minus remaining balance, so the listing needs a list price and you need a remaining balance)':'')+'.';(el[miss[0][0]]||el.termY).focus();return;}
    if(Number(loan.term)<1||Number(loan.term)>480){err.hidden=false;err.textContent='Balance Loan Term must be between 1 month and 40 years.';el.termY.focus();return;}
    const btn=$('button[type=submit]',f);btn.disabled=true;btn.textContent='Saving…';const res=await MockAPI.reviewAction('verify',[key],{on:true,loan});
    if(!res||res.ok===false){btn.disabled=false;btn.textContent='Save and mark Verified';err.hidden=false;err.textContent=res&&res.error||'Could not save.';return;}
    A.rvVerify=null;paint();feedback('Verified. The listing can now be approved and posted.');}
  /* Dec 25, 2026: Rejected and Off market rows load only when asked for (Rejected / Off market button, or a search). */
  const RV_ARCHIVE=['Rejected','Off market'];
  function rvNeedArchive(){return MockAPI.loadReviewArchive&&MockAPI.reviewCounts&&MockAPI.reviewCounts()&&!MockAPI.reviewArchiveLoaded()&&(RV_ARCHIVE.includes(A.rvSt)||String(A.rvQ||'').trim().length>=3);}
  function rvLoadArchive(){if(A.rvArcLoading)return;A.rvArcLoading=true;Promise.resolve(MockAPI.loadReviewArchive()).then(res=>{A.rvArcLoading=false;if(res&&res.ok===false)feedback(res.error||'Could not load the rejected listings.');if(state.route==='admin'&&A.tab==='review')paint();});}
  function admReview(){if(rvNeedArchive())setTimeout(rvLoadArchive,0);const all=MockAPI.getReview(),ls=rvRows(),picked=[...A.rvPick].filter(k=>ls.some(r=>r.listing_key===k));
    const counts=MockAPI.reviewCounts&&MockAPI.reviewCounts(),arcIn=!counts||!MockAPI.reviewArchiveLoaded||MockAPI.reviewArchiveLoaded(),stCount=s=>!arcIn&&counts&&RV_ARCHIVE.includes(s)?(counts[s]||0):all.filter(r=>r.review_status===s).length,total=arcIn||!counts?all.length:Object.values(counts).reduce((t,n)=>t+n,0);
    return (A.rvVerify?rvVerifyForm():'')+`<div class="rv-modes"><span>Review and Post: <b>${esc(MockAPI.flag('review_and_post')||'Yes')}</b></span><span>Review and Send Email: <b>${esc(MockAPI.flag('review_and_send_email')||'Yes')}</b></span><span class="${MockAPI.flag('production')==='Yes'?'':'rv-test'}">Production: <b>${esc(MockAPI.flag('production')||'No')}</b>${MockAPI.flag('production')==='Yes'?'':` · agent emails go to ${esc(MockAPI.flag('to_email')||'the To Email')}`}</span><button class="adm-link" data-action="adm-tab" data-tab="config">Change in Configuration</button><span class="rv-run">${A.rvLast?`<small class="adm-muted">${esc(A.rvLast)}</small>`:''}<button class="adm-mini" data-action="rv-run">Run detection now</button></span></div>${feedBar()}
      <form class="adm-filters" id="admReviewFilters"><label class="adm-search"><input name="rvQ" value="${esc(A.rvQ)}" placeholder="Search address, MLS #, agent…" aria-label="Search the review list"></label>
      <select name="rvType" aria-label="Match type"><option value="">Any match</option>${RV_TYPES.map(s=>`<option ${A.rvType===s?'selected':''}>${s}</option>`).join('')}</select>
      <select name="rvField" aria-label="Where the keyword was found"><option value="">Any remarks</option>${RV_FIELDS.map(([v,l])=>`<option value="${v}" ${A.rvField===v?'selected':''}>${l}</option>`).join('')}</select>
      <select name="rvVer" aria-label="Verified"><option value="">Verified: any</option><option value="yes" ${A.rvVer==='yes'?'selected':''}>Verified on</option><option value="no" ${A.rvVer==='no'?'selected':''}>Verified off</option></select>
      <select name="rvMail" aria-label="Email status"><option value="">Any email status</option>${EMAIL_STATUSES.map(s=>`<option ${A.rvMail===s?'selected':''}>${s}</option>`).join('')}</select></form>
      <div class="adm-pipeline rv-pipeline">${RV_STATUSES.map(s=>`<button data-action="rv-filter" data-st="${A.rvSt===s?'':s}" class="${A.rvSt===s?'on':''}"><b>${stCount(s)}</b>${s}</button>`).join('')}</div>${A.rvArcLoading?'<p class="adm-muted rv-arc-note">Loading the rejected and off-market listings…</p>':!arcIn&&counts&&RV_ARCHIVE.some(s=>counts[s])?`<p class="adm-muted rv-arc-note">Rejected and off-market listings (${(counts?RV_ARCHIVE.reduce((t,s)=>t+(counts[s]||0),0):0).toLocaleString()}) load when you pick them above or search, so the admin pages open faster. <button type="button" class="adm-link" data-action="rv-arc">Load them now</button></p>`:''}
      ${picked.length?`<div class="rv-bulk"><b>${picked.length} selected</b><button class="adm-mini" data-action="rv-bulk" data-op="approve">Approve &amp; Post</button><button class="adm-mini" data-action="rv-bulk" data-op="reject">Reject</button><button class="adm-link" data-action="rv-clear-pick">Clear</button></div>`:''}
      <div class="adm-table-wrap"><table data-total="${total}" class="adm-table rv-table"><thead><tr><th><input type="checkbox" data-rv-all aria-label="Select all shown" ${ls.length&&picked.length===ls.length?'checked':''}></th><th>Home</th><th title="Listing date in the MLS">Listing date</th><th title="When this site first found the listing">Date added</th><th>Match</th><th title="Which remarks mention the assumable loan">Remarks</th><th>Review</th><th><span class="rv-vhead">${info(verifiedDef(),'Verified definition')}<span>Verified</span></span></th><th>Agent email</th><th></th></tr></thead><tbody>
      ${ls.map(rvRow).join('')||`<tr><td colspan="10" class="adm-empty">${all.length?'No listings match these filters.':'No assumable listings detected yet. Detection runs each time the admin portal opens, or use Run detection now.'}</td></tr>`}
      </tbody></table></div><p class="adm-foot">${ls.length} of ${total.toLocaleString()} detected listings${arcIn?'':' (rejected and off-market not loaded)'} · agent remarks are shown here only, never on the website.</p>`;}
  function gmailCard(){const g=MockAPI.getGmail()||{},email=esc(MockAPI.flag('outreach_email')||'');let msg,tone;
    if(!g.setUp){msg='Gmail is not set up on the server yet. Add the GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET secrets to the Worker, then connect.';tone='bad';}
    else if(!g.connected){msg=`Not connected. Connect ${email} so agent emails and error alerts can be drafted and sent.`;tone='bad';}
    else if(!g.matches){msg=`Connected as ${esc(g.email)}, but the Email setting is ${email}. Emails and alerts are paused until they match.`;tone='warn';}
    else if(g.canSend===false){msg=`Connected as <b>${esc(g.email)}</b>, but <b>Gmail sending was not allowed</b>, so emails and alerts fail. Click <b>Reconnect Gmail</b> and, on Google’s screen, tick <b>Manage drafts and send emails</b> (or <b>Select all</b>).`;tone='bad';}
    else {msg=`Connected as <b>${esc(g.email)}</b> since ${esc(when(g.connectedAt))}.`;tone='ok';}
    return `<section class="cfg-gmail ${tone}"><div><h3>Gmail connection</h3><p>${msg}</p></div><div class="cfg-gmail-actions">${g.setUp?`<a class="adm-mini" href="/api/gmail/connect">${g.connected?'Reconnect Gmail':'Connect Gmail'}</a>`:''}${g.connected?`<button class="adm-mini" data-action="cfg-test-alert">Send test alert</button><button class="adm-link danger" data-action="cfg-gmail-off">Disconnect</button>`:''}</div></section>`;}
  function flagRow(f){const id='cfg-'+f.key,changed=f.value!==f.def,def=f.def.length>70?f.def.slice(0,70)+'…':f.def;
    const control=f.type==='yesno'
      ?`<label class="cfg-switch"><input type="checkbox" role="switch" id="${id}" data-flag-toggle="${esc(f.key)}" ${f.value==='Yes'?'checked':''}><span></span><b>${f.value==='Yes'?'Yes':'No'}</b></label>`
      :`<form class="cfg-form" data-flag-form="${esc(f.key)}">${f.type==='longtext'?`<textarea id="${id}" name="value" rows="${f.key==='email_body'?12:/_disclaimer$/.test(f.key)?9:/_(match|block|related)$/.test(f.key)?8:3}">${esc(f.value)}</textarea>`:f.type==='password'?`<input id="${id}" name="value" type="password" value="" autocomplete="new-password" minlength="8" placeholder="Type a new password" spellcheck="false">`:f.type==='number'?`<span class="cfg-num"><input id="${id}" name="value" type="number" value="${esc(f.value)}" min="${f.min??''}" max="${f.max??''}" step="${f.step??'any'}" inputmode="decimal">${f.unit?`<em>${esc(f.unit)}</em>`:''}</span>`:`<input id="${id}" name="value" type="${f.type==='gmail'||f.type==='email'?'email':'text'}" value="${esc(f.value)}"${f.type==='url'?` placeholder="https://… (leave empty to hide)" inputmode="url" autocomplete="url" spellcheck="false"`:''}>`}<button class="adm-btn" type="submit">Save</button>${f.type==='url'&&f.value?`<a class="adm-link" href="${esc(f.value)}" target="_blank" rel="noopener">Open ↗</a>`:''}</form>`;
    return `<div class="cfg-row"><div class="cfg-label"><span class="cfg-name"><label for="${id}">${esc(f.name)}</label>${info(f.info,f.name)}</span><small class="adm-muted">${f.type==='password'?'A password is set. It is never shown.':f.type==='url'?(f.value?'Shown in the footer':'Not set, so hidden on the site'):(f.optional&&!f.value?'Empty, so nothing is added':`Default: ${esc(def.replace(/\n/g,' '))}`)}</small><small class="adm-muted">${f.updatedBy?`Changed by ${esc(f.updatedBy)} · ${esc(when(f.updatedAt))}`:'Using the default'}</small>${changed?`<button type="button" class="adm-link" data-action="cfg-reset" data-key="${esc(f.key)}">Reset to default</button>`:''}</div><div class="cfg-control">${control}</div></div>`;}
  function errorsPanel(){const es=MockAPI.getAutomationErrors(),off=MockAPI.flag('error_alerts')==='No';
    /* Collapsed by default; A.errOpen remembers whether the admin opened it (set by the toggle listener below). */
    const last=es[0];
    return `<details class="adm-panel cfg-errors" data-cfg-errors ${A.errOpen?'open':''}><summary><h3>Automation errors${es.length?` <span class="rv-count">${es.length}</span>`:''}</h3><small class="adm-muted cfg-err-peek">${es.length?`Latest: ${esc(last.automation)} · ${esc(when(last.at))}`:'No errors'} · ${A.errOpen?'Hide':'Show'}</small></summary>${es.length?'<div class="cfg-err-bar"><button class="adm-mini" data-action="cfg-err-dismiss" data-id="all">Dismiss all</button></div>':''}${es.length?`<ul>${es.map(e=>`<li><div><b>${esc(e.automation)}</b>${e.listingKey?` · ${esc(e.listingKey)}`:''}<small class="adm-muted">${esc(when(e.at))} · ${e.notified===1?'Emailed to you':e.notified===2?'Already emailed today':e.notifyError?esc(e.notifyError):off?'Alerts are off':'Not emailed'}</small><p>${esc(e.message)}</p></div><button class="adm-link" data-action="cfg-err-dismiss" data-id="${e.id}">Dismiss</button></li>`).join('')}</ul>`:'<p class="adm-muted">No errors. When an automation fails, it shows here and is emailed to you.</p>'}</details>`;}
  function auditPanel(){const rows=MockAPI.getAudit().slice(0,50);
    return `<details class="adm-panel cfg-audit" data-cfg-audit ${A.auditOpen?'open':''}><summary><h3>Change history</h3><small class="adm-muted">${rows.length?'Last '+rows.length+' changes':'No changes yet'}</small></summary>${rows.length?`<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Item</th><th>Old</th><th>New</th></tr></thead><tbody>${rows.map(a=>`<tr><td>${esc(when(a.at))}</td><td>${esc(a.actor||'')}</td><td>${esc(a.action)}</td><td>${esc(a.target||'')}</td><td class="adm-msg">${esc(a.oldValue||'')}</td><td class="adm-msg">${esc(a.newValue||'')}</td></tr>`).join('')}</tbody></table></div>`:''}</details>`;}
  /* ---------- Validation Errors (admin only) ----------
     Rules that look for records with missing or unexpected values, listed under Settings → Validation Errors.
     Each rule names its area (which records it checks) and returns the records that break it. To add a rule,
     add one entry to VAL_RULES; an area that is new also needs an entry in VAL_AREAS (how to show and fix a record). */
  const valBlank=v=>!String(v==null?'':v).trim();
  const valOff=(v,list)=>!valBlank(v)&&!(list||[]).includes(v);
  const valOpenTasks=()=>MockAPI.getTasks().filter(t=>t.status!=='Done');
  const valTaskOwners=()=>[...(MockAPI.TASK_OWNERS||[]),...MockAPI.getUsers().filter(u=>u.role==='admin').map(u=>u.name)];
  const VAL_AREAS={
    tasks:{label:'Tasks',name:t=>t.task||t.id,detail:t=>[t.owner,t.status,t.dueDate?'Due '+crmDate(t.dueDate):'',t.category].filter(Boolean).join(' · '),
      fix:id=>{A.tab='tasks';if(A.taskView==='board')A.taskView='full';A.taskQ='';A.taskSt='';A.taskDue='';A.taskPri='';A.taskOwner='';A.taskCat='';A.taskLead='';A.taskFrom=null;A.taskCopy=null;A.taskEdit=id;vwIntent='edit';vwIntentAt=Date.now();paint();
        setTimeout(()=>{const f=$('#admTaskForm');taskFormFit();f?.scrollIntoView({block:'center',behavior:'smooth'});},0);}}
  };
  const VAL_TASK_REQUIRED=[['dueDate','due date'],['category','category'],['frequency','frequency'],['owner','owner'],['priority','priority'],['status','status']];
  const VAL_TASK_LISTED=[['owner','Owner',valTaskOwners,'the Task owner list (Admin → Dropdowns) or an admin user'],['category','Category',()=>MockAPI.TASK_CATEGORIES,'the Task category list (Admin → Dropdowns)'],
    ['status','Status',()=>MockAPI.TASK_STATUSES,'the Task status list (Admin → Dropdowns)'],['priority','Priority',()=>MockAPI.TASK_PRIORITIES,'the Task priority list (Admin → Dropdowns)'],['frequency','Frequency',()=>MockAPI.TASK_FREQUENCIES,'the frequency choices']];
  const VAL_RULES=[
    ...VAL_TASK_REQUIRED.map(([k,l])=>({id:'task-no-'+k,area:'tasks',label:`No ${l}`,problem:()=>`No ${l}.`,rows:()=>valOpenTasks().filter(t=>valBlank(t[k]))})),
    ...VAL_TASK_LISTED.map(([k,l,list,where])=>({id:'task-bad-'+k,area:'tasks',label:`${l} not in its list`,problem:t=>`${l} “${t[k]}” is not in ${where}.`,rows:()=>{const ok=list();return valOpenTasks().filter(t=>valOff(t[k],ok));}}))
  ];
  /* Every broken rule, one entry per record and rule. A rule that fails is skipped, so one bad rule cannot hide the others. */
  function valIssues(){const out=[];for(const r of VAL_RULES){let rows=[];try{rows=r.rows()||[];}catch(e){console.warn('Validation rule failed',r.id,e);}rows.forEach(rec=>out.push({rule:r,rec}));}return out;}
  const valCount=()=>valIssues().length;
  function admValidation(){const all=valIssues(),by=id=>all.filter(x=>x.rule.id===id).length,pick=VAL_RULES.some(r=>r.id===A.valRule)?A.valRule:'',ls=all.filter(x=>!pick||x.rule.id===pick);
    const areas=[...new Set(VAL_RULES.map(r=>r.area))];
    return `<p class="adm-muted val-lead">These rules run each time this page opens. Open tasks are checked; tasks marked Done are skipped. Click <b>Fix</b> to open the record, correct it and save; it drops off this list.</p>
      ${areas.map(a=>`<h3 class="val-area">${esc(VAL_AREAS[a].label)}</h3><div class="adm-pipeline val-rules">${VAL_RULES.filter(r=>r.area===a).map(r=>{const n=by(r.id);return `<button type="button" data-action="val-rule" data-rule="${pick===r.id?'':esc(r.id)}" class="${pick===r.id?'on':''}${n?' late':' val-ok'}" aria-pressed="${pick===r.id}"><b>${n}</b>${esc(r.label)}</button>`;}).join('')}</div>`).join('')}
      <div class="adm-table-wrap"><table class="adm-table val-table"><thead><tr><th>Area</th><th>Rule</th><th>Record</th><th>Details</th><th>Problem</th><th></th></tr></thead><tbody>
      ${ls.map(({rule,rec})=>{const ar=VAL_AREAS[rule.area];return `<tr><td>${esc(ar.label)}</td><td>${esc(rule.label)}</td><td><b>${esc(ar.name(rec))}</b></td><td>${esc(ar.detail(rec))||'<span class="adm-muted">—</span>'}</td><td>${esc(rule.problem(rec))}</td><td class="adm-edit-col"><button type="button" class="adm-mini" data-action="val-fix" data-area="${esc(rule.area)}" data-id="${esc(rec.id)}">Fix</button></td></tr>`;}).join('')
        ||`<tr><td colspan="6" class="adm-empty">${pick?'No records break this rule.':'No validation errors. Every record passes every rule.'}</td></tr>`}
      </tbody></table></div><p class="adm-foot">${ls.length} of ${all.length} error${all.length===1?'':'s'} · ${VAL_RULES.length} rules · only admins can see this list.</p>`;}
  function valDo(action,t){
    if(action==='val-rule'){A.valRule=t.dataset.rule||'';paintAdm();return true;}
    if(action==='val-fix'){const ar=VAL_AREAS[t.dataset.area];if(ar)ar.fix(t.dataset.id);return true;}
    return false;}
  function admConfig(){const flags=MockAPI.getFlags(),q=A.cfgQ.toLowerCase(),groups=[...new Set(flags.map(f=>f.group))],shown=flags.filter(f=>!q||(f.name+' '+f.info+' '+f.group).toLowerCase().includes(q));
    return `${gmailCard()}<form class="adm-filters" id="admCfgFilters"><label class="adm-search"><input name="cfgQ" value="${esc(A.cfgQ)}" placeholder="Search settings…" aria-label="Search settings"></label>${foldBar('cfg-fold')}</form>
      ${groups.map(g=>{const fs=shown.filter(f=>f.group===g);const closed=!q&&(A.cfgClosed||new Set()).has(g);return fs.length?`<details class="cfg-group" data-cfg-group="${esc(g)}" ${closed?'':'open'}><summary><h3>${esc(g)}</h3><small class="adm-muted">${fs.length} setting${fs.length===1?'':'s'}</small></summary>${fs.map(flagRow).join('')}</details>`:'';}).join('')||'<p class="adm-empty">No settings match.</p>'}
      ${testMailPanel()}${demoPanel()}${errorsPanel()}${auditPanel()}`;}
  /* Remove the leftover demo records tied to the built-in sample homes (GLVAR… keys). Counts first, then asks. */
  function demoPanel(){const d=A.demo;return `<section class="adm-panel cfg-demo"><div class="cfg-tm-head"><h3>Remove demo records</h3><small class="adm-muted">Deletes loans, loan details, assumable review rows and turnkey rentals that belong to the built-in sample homes (listing keys GLVAR…). Real MLS listings are not touched.</small></div>
      <p>${d&&d.result?esc(d.result):''}</p><button type="button" class="adm-mini" data-action="demo-purge">${d&&d.busy?'Working…':'Check and remove demo records'}</button></section>`;}
  /* Send one email of a chosen kind, exactly as configured, to check it before it goes to clients or agents. */
  function testMailPanel(){const t=A.testMail||(A.testMail={kind:'Agent email',to:'',mls:'',bcc:false}),to=t.to||MockAPI.flag('to_email')||'',g=MockAPI.getGmail(),bcc=String(MockAPI.flag('bcc_emails')||'');
    const kinds=[['Agent email','Assumable loan email to the listing agent'],['Birthday','Birthday wish'],['Loan anniversary','Loan closing anniversary'],['Home anniversary','Home closing anniversary']];
    return `<section class="adm-panel cfg-testmail"><div class="cfg-tm-head"><h3>Send a test email</h3><small class="adm-muted">Sends one email built from the subject, email body${t.kind==='Agent email'?', loan table':''} and disclaimer saved above, with sample details, marked [TEST]. Save your changes first.</small></div>
      <form id="cfgTestMail" class="cfg-tm-form" novalidate>
        <label>Email<select name="kind">${kinds.map(([v,l])=>`<option value="${v}" ${t.kind===v?'selected':''}>${l}</option>`).join('')}</select></label>
        <label>Send to<input name="to" type="email" value="${esc(to)}" placeholder="you@example.com" autocomplete="email"></label>
        ${t.kind==='Agent email'?`<label><span>MLS # <span class="adm-muted">(optional)</span></span><input name="mls" value="${esc(t.mls||'')}" placeholder="Sample listing if empty" inputmode="numeric"></label>`:''}
        <label class="cfg-tm-check"><input type="checkbox" name="bcc" ${t.bcc?'checked':''} ${bcc?'':'disabled'}> Also send to the BCC addresses${bcc?` <span class="adm-muted">(${esc(bcc)})</span>`:' <span class="adm-muted">(none set)</span>'}</label>
        <button class="studio-btn" type="submit" ${g&&g.connected?'':'disabled title="Connect Gmail first"'}>Send test email</button>
        <p class="auth-error" role="alert" hidden></p></form></section>`;}
  async function saveFlagForm(f){const key=f.dataset.flagForm,fl=MockAPI.getFlags().find(x=>x.key===key),input=f.elements.value;const res=await MockAPI.saveFlag(key,input.value);
    if(!res||res.ok===false){input.setAttribute('aria-invalid','true');input.focus();feedback(res&&res.error||'Not saved.');return;}
    A.cfgDirty.delete(key);paint();if(key.startsWith('social_'))renderSocial();const g=MockAPI.getGmail();feedback(`${fl.name} saved.`+(key==='outreach_email'&&g&&g.connected&&!g.matches?' Reconnect Gmail with this address.':''));}
  /* Admin → Dropdowns: every dropdown list the Tasks, Closed loans and Closed homes forms use. One value per line;
     the order here is the order in the dropdown. */
  function admDropdowns(){const D=MockAPI.getDropdowns();
    if(!D)return `<p class="crm-empty big">Dropdown lists are saved in the database. Sign in as an admin on the live site to edit them.</p>`;
    const groups=[...new Set(D.meta.map(m=>m.table))],q=String(A.ddQ||'').trim().toLowerCase();
    const card=m=>{const vals=D.lists[m.key]||[],extra=D.extra[m.key]||[],keep=m.keep.length?`<p class="dd-keep">${m.keep.map(esc).join(' and ')} can’t be removed: the site depends on ${m.keep.length===1?'it':'them'}.</p>`:'';
      const ex=extra.length?`<div class="dd-extra"><span><b>In use but not in this list:</b> ${extra.slice(0,30).map(x=>`${esc(x.value)} <small>(${x.count})</small>`).join(', ')}${extra.length>30?` and ${extra.length-30} more`:''}</span><button type="button" class="adm-link" data-action="dd-add-extra" data-key="${esc(m.key)}">Add ${extra.length===1?'it':'them'} to the list</button></div>`:'';
      return `<form class="crm-panel dd-card dd-form" data-key="${esc(m.key)}" novalidate><header><h3>${esc(m.label)}</h3><span class="adm-muted">${vals.length} value${vals.length===1?'':'s'}${D.custom[m.key]?'':m.hasDefault?' · built-in list':' · from the values in use'}</span></header>
        ${m.note?`<p class="adm-muted dd-note">${esc(m.note)}</p>`:''}${keep}
        <label class="dd-values"><span class="sr-only">${esc(m.label)} values, one per line</span><textarea name="values" rows="${Math.min(14,Math.max(4,vals.length+1))}" spellcheck="false" ${m.upper?'style="text-transform:uppercase"':''}>${esc(vals.join('\n'))}</textarea></label>${ex}
        <div class="dd-foot"><small class="adm-muted">One value per line, in dropdown order.</small><span class="dd-msg" role="status"></span>${D.custom[m.key]?`<button type="button" class="adm-link" data-action="dd-reset" data-key="${esc(m.key)}">${m.hasDefault?'Reset to built-in list':'Reset to values in use'}</button>`:''}<button class="adm-btn" type="submit">Save</button></div></form>`;};
    const shown=m=>!q||(m.table+' '+m.label+' '+(D.lists[m.key]||[]).join(' ')).toLowerCase().includes(q);
    return `<div class="crm-top"><form class="adm-filters crm-filters" id="ddFilters" onsubmit="return false"><label class="crm-search"><span class="sr-only">Find a list or value</span><input name="ddQ" value="${esc(A.ddQ||'')}" placeholder="Find a list or value…" autocomplete="off"></label>${foldBar('dd-fold')}</form></div>
      <p class="adm-muted dd-intro">These lists fill the dropdowns on Tasks, Closed loans and Closed homes, and are what imports and saves are checked against. Removing a value never changes records that already use it: they keep their value, and it stays a choice when you edit them.</p>
      <div id="ddResults">${ddGroups(D,groups,q,card,shown)}</div>`;}
  /* Which Dropdowns groups are folded shut; kept while you search or save. */
  const ddShut=()=>A.ddShut||(A.ddShut=new Set());
  document.addEventListener('toggle',e=>{const d=e.target;if(d&&d.matches&&d.matches('details.dd-group')&&d.dataset.g){if(d.open)ddShut().delete(d.dataset.g);else ddShut().add(d.dataset.g);}},true);
  function ddGroups(D,groups,q,card,shown){return `${groups.map(g=>{const ms=D.meta.filter(m=>m.table===g&&shown(m));return ms.length?`<details class="dd-group" data-g="${esc(g)}" ${ddShut().has(g)?'':'open'}><summary><h2>${esc(g)}</h2><span class="adm-muted">${ms.length} list${ms.length===1?'':'s'}</span></summary><div class="dd-grid">${ms.map(card).join('')}</div></details>`:'';}).join('')||'<p class="crm-empty big">No list or value matches.</p>'}`;}
  function ddInput(e){const el=e.target;if(!el.closest||!el.closest('#ddFilters'))return false;A.ddQ=el.value;const r=$('#ddResults');if(r){const tmp=document.createElement('div');tmp.innerHTML=admDropdowns();const n=tmp.querySelector('#ddResults');if(n)r.innerHTML=n.innerHTML;}return true;}
  async function ddSubmit(f){const key=f.dataset.key,msg=$('.dd-msg',f),btn=$('button[type=submit]',f);btn.disabled=true;msg.textContent='Saving…';msg.className='dd-msg';
    const res=await MockAPI.saveDropdown(key,f.elements.values.value.split('\n'));btn.disabled=false;
    if(!res||!res.ok){msg.textContent=res&&res.error||'Could not save the list.';msg.className='dd-msg err';return;}
    feedback('List saved.');paint();}
  async function ddDo(action,t){const key=t.dataset.key;
    if(action==='dd-add-extra'){const f=t.closest('form'),D=MockAPI.getDropdowns(),ta=f.elements.values;const add=(D.extra[key]||[]).map(x=>x.value);ta.value=(ta.value.replace(/\s+$/,'')+'\n'+add.join('\n')).replace(/^\n/,'');ta.rows=Math.min(14,ta.value.split('\n').length+1);t.closest('.dd-extra').remove();const m=$('.dd-msg',f);m.textContent='Added below. Click Save to keep them.';m.className='dd-msg';return true;}
    if(action==='dd-reset'){const res=await MockAPI.resetDropdown(key);if(res&&res.ok){feedback('List reset.');paint();}else feedback(res&&res.error||'Could not reset the list.');return true;}
    return false;}
  /* UI standard (Dec 27, 2026): one Expand all / Collapse all control for every screen: same buttons, same order,
     at the right end of the toolbar. Sends both data-fold (open/shut) and data-open (1/0) for the existing handlers. */
  function foldBar(action){return `<span class="ui-fold" role="group" aria-label="Expand or collapse all"><button type="button" class="adm-mini" data-action="${action}" data-fold="open" data-open="1">Expand all</button><button type="button" class="adm-mini" data-action="${action}" data-fold="shut" data-open="0">Collapse all</button></span>`;}
  function admBody(){return A.tab==='listings'?listingFilters()+`<div id="admTable">${listingTable()}</div>`:A.tab==='leads'?`<div id="admTable">${admLeads()}</div>`:A.tab==='tasks'?`<div id="admTable">${admTasks()}</div>`:A.tab==='deals'?admDeals():A.tab==='buildrates'?admBuilderRates():A.tab==='qmi'?admQmi():A.tab==='newsletter'?admNewsletter():A.tab==='closed'?admClosed():A.tab==='partners'?admPartners():A.tab==='cpas'?admVendors('cpa'):A.tab==='attorneys'?admVendors('attorney'):A.tab==='referrers'?admVendors('referrer'):A.tab==='help'?guideBox('admin'):A.tab==='notify'?`<section class="crm-panel push-page"><header><h3>Phone notifications ${PUSH.sub?'<span class="tf-on">On</span>':''}</h3></header>${pushCard()}</section>`:A.tab==='referrals'?admReferrals():A.tab==='showings'?admShowings():A.tab==='payments'?admPayments():A.tab==='loans'?admLoans():A.tab==='lost'?admLost():A.tab==='arm'?admArm():A.tab==='brand'?admBrand():A.tab==='work'?admWork():A.tab==='refi'?admRefi():A.tab==='rates'?admRates():A.tab==='rentals'?admRentals():A.tab==='investors'?admInvestors():A.tab==='prices'?admPrices():A.tab==='loanpays'?admLoanPayments():A.tab==='greetings'?admGreetings():A.tab==='users'?amCard()+admUsers():A.tab==='data'?admData():A.tab==='review'?admReview():A.tab==='backups'?admBackups():A.tab==='config'?admConfig():A.tab==='validation'?admValidation():A.tab==='dropdowns'?admDropdowns():A.tab==='menu'?admMenu():`<div class="w-screen" data-screen="overview">${admOverview()}</div>`;}
  /* Admin menu order and section headings (Arrange menu). Saved items are menu keys or "h:Heading"; menu items
     not in the saved order (new ones) keep their default place at the end. */
  const ADM_TABS=()=>[['overview','Overview',ICON.grid],['listings','Listings and Loans',ICON.home],['prices','Price Changes',ICON.trend],['leads','CRM',ICON.inbox],['deals','Builder Deals',ICON.home],['buildrates','Builder Rate Offers',ICON.trend],['qmi','Builder Quick Move-in Homes',ICON.home],['newsletter','Newsletter',ICON.star],['closed','Closed Homes',ICON.check],['partners','Realtor Partners',ICON.users],['payments','Home Payments',ICON.cash],['loans','Closed Loans',ICON.bank],['loanpays','Loan Payments',ICON.cash],['lost','Lost Clients',ICON.users],['arm','ARM Records',ICON.bank],['brand','Branding',ICON.star],['work','Work Hours',ICON.tasks],['refi','Refi Opportunities',ICON.trend],['rates','Today’s Rates',ICON.cash],['greetings','Greetings',ICON.star],['review','Assumable for Review',ICON.flag],['rentals','TurnKey Rentals',ICON.trend],['tasks','Tasks',ICON.tasks],['users','Users',ICON.users],['investors','Investor Access',ICON.lock||ICON.users],['cpas','CPAs',ICON.users],['attorneys','Attorneys',ICON.users],['referrers','Other Referral Sources',ICON.users],['referrals','Referral Sources',ICON.star],['showings','Showings',ICON.grid],['help','Admin Guide',ICON.star],['notify','Phone Notifications',ICON.star],['menu','Website Menu',ICON.grid],['config','Configurations',ICON.gear],['validation','Validation Errors',ICON.flag],['dropdowns','Dropdowns',ICON.grid],['data','Database',ICON.db],['backups','Backups',ICON.db]];
  /* Admin menu: menus (headings, written "h:Name") with sub-menus under them. An item written "^key" sits at the
     top level and ends the menu above it (like Tasks). Pseudo items: the three CRM views and Arrange Menus. */
  const NAV_DEFAULT=['overview','h:CRM','crm-dashboard','crm-leads','crm-pipeline','showings','referrals','refi','h:Review','listings','review','prices','deals','buildrates','qmi','rentals','^tasks','h:Data','loans','loanpays','lost','arm','closed','payments','h:Vendors','partners','users','investors','cpas','attorneys','referrers','h:Settings','notify','help','greetings','newsletter','rates','menu','config','brand','work','validation','dropdowns','data','backups','arrange'];
  const NAV_PSEUDO={'crm-dashboard':['crm-dashboard','Dashboard',ICON.grid],'crm-leads':['crm-leads','Contacts',ICON.inbox],'crm-pipeline':['crm-pipeline','Pipeline',ICON.trend],arrange:['arrange','Arrange Menus',ICON.grid]};
  const NAV_ICONS={crm:ICON.inbox,review:ICON.flag,data:ICON.db,vendors:ICON.users,settings:ICON.gear};
  let navBadge=()=>0;
  const navKey=x=>String(x).replace(/^\^/,'');
  function navDefs(tabs){const m=new Map(tabs.filter(t=>t[0]!=='leads').map(t=>[t[0],t]));Object.entries(NAV_PSEUDO).forEach(([k,v])=>m.set(k,v));return m;}
  function navItems(tabs){const defs=navDefs(tabs);let saved=A.navDraft||MockAPI.getAdminMenu()||[];
    // A menu saved before menus and sub-menus existed has no CRM sub-menus: start from the new default.
    if(!A.navDraft&&!saved.some(x=>navKey(x)==='crm-leads'))saved=NAV_DEFAULT;
    const used=new Set(),out=[];
    for(const x of saved){if(x.startsWith('h:'))out.push(x);else if(defs.has(navKey(x))&&!used.has(navKey(x))){out.push(x);used.add(navKey(x));}}
    // A menu item added after the menu was arranged goes right after the item it follows in the standard menu.
    for(const k of defs.keys())if(!used.has(k)){const i=NAV_DEFAULT.indexOf(k);let at=-1;for(let j=i-1;j>=0&&at<0;j--){const p=NAV_DEFAULT[j];if(!p.startsWith('h:'))at=out.findIndex(x=>navKey(x)===navKey(p));}if(i>0&&at>=0)out.splice(at+1,0,k);else out.push(k);used.add(k);}return out;}
  /* Group the flat list: [{type:'item',key} | {type:'group',name,items:[key…]}] */
  function navTree(items){const out=[];let g=null;
    for(const x of items){if(x.startsWith('h:')){g={type:'group',name:x.slice(2),items:[]};out.push(g);continue;}
      if(x.startsWith('^')||!g){g=x.startsWith('^')?null:g;out.push({type:'item',key:navKey(x)});continue;}
      g.items.push(navKey(x));}
    return out.filter(n=>n.type==='item'||n.items.length);}
  const navOpenSet=()=>{if(!A.navOpen){try{A.navOpen=new Set(JSON.parse(localStorage.getItem('sos-nav-open')||'[]'));}catch{A.navOpen=new Set();}}return A.navOpen;};
  const navSaveOpen=()=>{try{localStorage.setItem('sos-nav-open',JSON.stringify([...navOpenSet()]));}catch{}};
  const crmSub=()=>C.view==='pipeline'?'crm-pipeline':C.view==='list'?'crm-leads':'crm-dashboard';
  const navActive=k=>k.startsWith('crm-')?A.tab==='leads'&&crmSub()===k:A.tab===k;
  function navArranged(tabs,button){const items=navItems(tabs);
    const defs=navDefs(tabs);
    if(!A.navArrange){const open=navOpenSet(),btn=(k,sub)=>{const d=defs.get(k);if(!d)return '';const html=button(...d);return html.replace('<button ',`<button ${sub?'data-sub="1" ':''}`).replace(/class="(on)?"/,`class="${navActive(k)?'on':''}${sub?' adm-sub':''}"`);};
      return `<nav>${navTree(items).map(n=>{if(n.type==='item')return btn(n.key,false);const act=n.items.some(navActive),isOpen=open.has(n.name)||act,badge=n.items.reduce((a,k)=>a+(navBadge(k)||0),0);
        return `<div class="adm-grp${act?' has-on':''}"><button type="button" class="adm-grp-h" data-action="nav-grp" data-g="${esc(n.name)}" aria-expanded="${isOpen}">${NAV_ICONS[n.name.toLowerCase()]||ICON.grid}<span>${esc(n.name)}</span>${!isOpen&&badge?`<b>${badge}</b>`:''}<i class="adm-grp-caret" aria-hidden="true">${isOpen?'▾':'▸'}</i></button>${isOpen?`<div class="adm-grp-items">${n.items.map(k=>btn(k,true)).join('')}</div>`:''}</div>`;}).join('')}</nav>`;}
    const n=items.length;
    return `<nav class="adm-nav-arrange" aria-label="Arrange the admin menu"><p class="adm-arr-help">Drag items, or use ↑ ↓. Items under a menu are its sub-menus; “⇤ Top level” takes an item out of its menu.</p>
      ${items.map((x,i)=>{const h=x.startsWith('h:'),top=x.startsWith('^')||(!h&&!items.slice(0,i).some(y=>y.startsWith('h:'))),t=h?null:defs.get(navKey(x));return `<div class="adm-arr-item${h?' is-h':top?' is-top':' is-sub'}" draggable="true" data-nav-i="${i}">
        <span class="adm-arr-grip" aria-hidden="true">⋮⋮</span>${h?`<input class="adm-arr-h" data-nav-h="${i}" value="${esc(x.slice(2))}" maxlength="40" aria-label="Menu name">`:`${t[2]}<span class="adm-arr-l">${t[1]}</span>`}
        <span class="adm-arr-btns"><button type="button" data-action="nav-move" data-i="${i}" data-d="-1" ${i===0?'disabled':''} aria-label="Move up">↑</button><button type="button" data-action="nav-move" data-i="${i}" data-d="1" ${i===n-1?'disabled':''} aria-label="Move down">↓</button>${h?`<button type="button" data-action="nav-del-h" data-i="${i}" aria-label="Remove menu">✕</button>`:items.slice(0,i).some(y=>y.startsWith('h:'))?`<button type="button" data-action="nav-level" data-i="${i}" title="${top?'Put it back under the menu above':'Show it on its own, not under a menu'}">${top?'⇥ Sub-menu':'⇤ Top level'}</button>`:''}</span></div>`;}).join('')}
      <div class="adm-arr-foot"><button type="button" class="adm-link" data-action="nav-add-h">+ Add menu</button><button type="button" class="adm-link" data-action="nav-reset">Reset to default</button><button type="button" class="adm-mini" data-action="nav-done">Done</button></div><small class="adm-arr-msg" role="status">${A.navMsg||''}</small></nav>`;}
  let navSaveTimer=null;
  function navSave(items){A.navDraft=items;A.navMsg='Saving…';clearTimeout(navSaveTimer);navSaveTimer=setTimeout(async()=>{const res=await MockAPI.saveAdminMenu(A.navDraft);A.navMsg=res&&res.ok?'Saved.':(res&&res.error||'Could not save.');const m=$('.adm-arr-msg');if(m)m.textContent=A.navMsg;},400);}
  function navCurrent(){return navItems(ADM_TABS());}
  function navDo(action,t){const items=navCurrent();
    if(action==='nav-arrange'){A.navArrange=true;A.navDraft=items;A.navMsg='';paint();return true;}
    if(action==='nav-done'){A.navArrange=false;A.navMsg='';paint();return true;}
    if(action==='nav-move'){const i=+t.dataset.i,j=i+(+t.dataset.d);if(j<0||j>=items.length)return true;[items[i],items[j]]=[items[j],items[i]];navSave(items);paint();$(`[data-action=nav-move][data-i="${j}"][data-d="${t.dataset.d}"]`)?.focus();return true;}
    if(action==='nav-grp'){const g=t.dataset.g,o=navOpenSet();if(t.getAttribute('aria-expanded')==='true')o.delete(g);else o.add(g);navSaveOpen();paint();return true;}
    if(action==='nav-level'){const i=+t.dataset.i;items[i]=items[i].startsWith('^')?items[i].slice(1):'^'+items[i];navSave(items);paint();return true;}
    if(action==='nav-add-h'){items.unshift('h:New menu');navSave(items);paint();const f=$('[data-nav-h="0"]');if(f){f.focus();f.select();}return true;}
    if(action==='nav-del-h'){items.splice(+t.dataset.i,1);navSave(items);paint();return true;}
    if(action==='nav-reset'){if(!confirm('Put the admin menu back to the standard menus and sub-menus?'))return true;clearTimeout(navSaveTimer);MockAPI.resetAdminMenu().then(()=>{A.navDraft=null;A.navMsg='Back to the original order.';paint();});return true;}
    return false;}
  // Drag and drop in Arrange menu, and renaming a heading.
  document.addEventListener('change',e=>{const t=e.target;if(!t.matches||!t.matches('[data-acct-show]'))return;t.closest('form').querySelectorAll('input[type=password],input[data-was-pw]').forEach(i=>{i.dataset.wasPw='1';i.type=t.checked?'text':'password';});});
  let navDragFrom=null;
  document.addEventListener('dragstart',e=>{const it=e.target.closest&&e.target.closest('.adm-arr-item');if(!it)return;navDragFrom=+it.dataset.navI;it.classList.add('dragging');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',String(navDragFrom));}catch{}});
  document.addEventListener('dragover',e=>{const it=e.target.closest&&e.target.closest('.adm-arr-item');if(!it||navDragFrom==null)return;e.preventDefault();const r=it.getBoundingClientRect(),after=e.clientY>r.top+r.height/2;$$('.adm-arr-item').forEach(x=>x.classList.remove('drop-before','drop-after'));it.classList.add(after?'drop-after':'drop-before');});
  document.addEventListener('drop',e=>{const it=e.target.closest&&e.target.closest('.adm-arr-item');if(!it||navDragFrom==null)return;e.preventDefault();const r=it.getBoundingClientRect(),after=e.clientY>r.top+r.height/2,items=navCurrent();
    let to=+it.dataset.navI+(after?1:0);const [m]=items.splice(navDragFrom,1);if(navDragFrom<to)to--;items.splice(to,0,m);navDragFrom=null;navSave(items);paint();});
  document.addEventListener('dragend',()=>{navDragFrom=null;$$('.adm-arr-item').forEach(x=>x.classList.remove('dragging','drop-before','drop-after'));});
  document.addEventListener('change',e=>{const k=e.target.closest&&e.target.closest('[data-dup-keep]');if(!k)return;(C.dup||(C.dup={keep:{}})).keep[k.dataset.dupKeep]=k.value;paintAdm();});
  document.addEventListener('change',e=>{const h=e.target.closest&&e.target.closest('[data-nav-h]');if(!h)return;const items=navCurrent(),i=+h.dataset.navH,v=h.value.replace(/\s+/g,' ').trim();if(!v){items.splice(i,1);}else items[i]='h:'+v.slice(0,40);navSave(items);paint();});
  /* ======================= Admin iPhone app (Dec 22, 2026) =======================
     The admin area installs on an iPhone from Safari: Share → Add to Home Screen. It is the same website, so it updates
     with every deploy. "App mode" = opened from the home-screen icon (or ?app=admin). On a phone the side menu becomes
     a bottom tab bar (Today · Tasks · Contacts · Showings · More) and Tasks show as cards. */
  const APP=(()=>{const sa=!!(navigator.standalone||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches));const on=sa||/[?&]app=admin\b/.test(location.search);
    if(on){document.documentElement.classList.add('sos-app');const vp=document.querySelector('meta[name=viewport]');if(vp&&!/viewport-fit/.test(vp.content))vp.content+=', viewport-fit=cover';}
    return {on,standalone:sa,sent:false};})();
  const isPhone=()=>window.matchMedia?matchMedia('(max-width: 760px)').matches:innerWidth<=760;
  /* ---------- Phone notifications (admins; Dec 22, 2026) ----------
     The app registers /sw.js, asks permission when you tap Turn on notifications, and sends the phone's address to
     the server (push.subscribe). iPhone allows this only in the app added to the Home Screen (iOS 16.4+). */
  const PUSH={reg:null,sub:null,prefs:null,loaded:false,loading:false,dismissed:(()=>{try{return localStorage.getItem('sos-push-later')==='1';}catch{return false;}})()};
  const pushSupported=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const PUSH_KINDS=[['feedback','Buyer answers on homes (Love it, Watch, Request a showing, Not for me)'],['leads','New website leads and inquiries'],['tasks','7 AM: tasks due today and overdue'],['showings','About an hour before each showing']];
  async function pushReg(){if(!pushSupported())return null;if(PUSH.reg)return PUSH.reg;try{PUSH.reg=await navigator.serviceWorker.register('/sw.js',{scope:'/'});}catch(e){PUSH.reg=null;}return PUSH.reg;}
  async function pushLoad(){if(PUSH.loading||PUSH.loaded)return;PUSH.loading=true;try{const r=await pushReg();PUSH.sub=r?await r.pushManager.getSubscription():null;
      if(PUSH.sub){const s=await MockAPI.pushAction('push.status');const me=(s&&s.devices||[]).find(d=>d.endpoint===PUSH.sub.endpoint);
        if(me)PUSH.prefs=me.prefs;else{const res=await MockAPI.pushAction('push.subscribe',{subscription:PUSH.sub.toJSON(),device:pushDevice()});PUSH.prefs={};if(res&&res.ok===false)PUSH.sub=null;}}}
    catch(e){}PUSH.loading=false;PUSH.loaded=true;if(state.route==='admin'||state.route==='account')paint();}
  const pushDevice=()=>{const ua=navigator.userAgent;return (/iPhone/.test(ua)?'iPhone':/iPad/.test(ua)?'iPad':/Android/.test(ua)?'Android':/Mac/.test(ua)?'Mac':/Windows/.test(ua)?'Windows':'Browser')+(APP.standalone?' app':' browser');};
  function pushCard(){
    if(!pushSupported())return isIOS()&&!APP.standalone?`<p class="adm-muted">On iPhone, notifications work only in the <b>SOS Admin</b> app on your Home Screen. Open it from the home-screen icon and turn them on there.</p>`:`<p class="adm-muted">This browser can't show notifications. Use the SOS Admin app on your iPhone.</p>`;
    if(window.Notification&&Notification.permission==='denied')return `<p class="adm-muted">Notifications are blocked for this app. On iPhone: <b>Settings → Notifications → ${document.documentElement.classList.contains('env-qa')?'SOS QA':'SOS Admin'} → Allow Notifications</b>, then come back here.</p>`;
    if(!PUSH.loaded)return '<p class="adm-muted">Checking…</p>';
    if(!PUSH.sub)return `<p>Get an alert on this phone when a buyer answers about a home, a new lead comes in, tasks are due, or a showing is coming up.</p><button type="button" class="studio-btn" data-action="push-on">Turn on notifications</button>`;
    const p=PUSH.prefs||{};return `<p class="adm-muted">On for this ${esc(pushDevice())}. Choose what to get:</p>
      <div class="push-prefs">${PUSH_KINDS.map(([k,l])=>`<label><input type="checkbox" data-push-pref="${k}" ${p[k]===false?'':'checked'}> ${esc(l)}</label>`).join('')}</div>
      <div class="push-acts"><button type="button" class="adm-mini" data-action="push-test">Send a test</button><button type="button" class="adm-link" data-action="push-off">Turn off on this phone</button></div>`;}
  function pushNudge(){if(!APP.on||PUSH.dismissed||!pushSupported()||(PUSH.loaded&&PUSH.sub))return '';if(window.Notification&&Notification.permission==='denied')return '';
    return `<div class="tf-nudge push-nudge" role="note"><span class="tf-nudge-ico" aria-hidden="true">🔔</span><div><b>Turn on notifications?</b><p>Buyer answers, new leads, tasks due at 7 AM and showing reminders, on this phone.</p>
      <div class="tf-nudge-acts"><button type="button" class="studio-btn" data-action="push-on">Turn on</button><button type="button" class="adm-link" data-action="push-later">Not now</button></div></div></div>`;}
  const urlB64=s=>{const p='='.repeat((4-s.length%4)%4),b=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0));};
  document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-action^="push-"]');if(!b)return;e.preventDefault();e.stopPropagation();pushDo(b.dataset.action,b);},true);
  document.addEventListener('change',async e=>{const c=e.target.closest&&e.target.closest('[data-push-pref]');if(!c||!PUSH.sub)return;const prefs={};document.querySelectorAll('[data-push-pref]').forEach(x=>prefs[x.dataset.pushPref]=x.checked);PUSH.prefs=prefs;
    const res=await MockAPI.pushAction('push.prefs',{endpoint:PUSH.sub.endpoint,prefs});feedback(res&&res.ok===false?res.error:'Saved.');});
  async function pushDo(a,b){
    if(a==='push-later'){PUSH.dismissed=true;try{localStorage.setItem('sos-push-later','1');}catch{}paint();return;}
    if(a==='push-on'){const perm=Notification.requestPermission();b.disabled=true;
      try{if((await perm)!=='granted'){feedback('Notifications were not allowed. You can allow them in iPhone Settings → Notifications.');b.disabled=false;paint();return;}
        const r=await pushReg();if(!r)throw new Error('This browser could not start notifications.');await navigator.serviceWorker.ready;
        const k=await MockAPI.pushAction('push.key');if(!k||!k.publicKey)throw new Error(k&&k.error||'The server did not answer.');
        let sub=await r.pushManager.getSubscription();if(!sub)sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlB64(k.publicKey)});
        const res=await MockAPI.pushAction('push.subscribe',{subscription:sub.toJSON(),device:pushDevice()});if(res&&res.ok===false)throw new Error(res.error);
        PUSH.sub=sub;PUSH.prefs={};PUSH.loaded=true;feedback('Notifications are on. Sending a test…');paint();await MockAPI.pushAction('push.test',{endpoint:sub.endpoint});
      }catch(err){feedback(err.message||'Notifications could not be turned on.');b.disabled=false;}return;}
    if(a==='push-test'){b.disabled=true;const res=await MockAPI.pushAction('push.test',{endpoint:PUSH.sub&&PUSH.sub.endpoint});b.disabled=false;feedback(res&&res.ok===false?res.error:'Test sent. It should arrive in a few seconds.');return;}
    if(a==='push-off'){b.disabled=true;try{const ep=PUSH.sub&&PUSH.sub.endpoint;await PUSH.sub?.unsubscribe();await MockAPI.pushAction('push.unsubscribe',{endpoint:ep});}catch{}PUSH.sub=null;PUSH.prefs=null;feedback('Notifications are off on this phone.');paint();return;}}
  /* Links from notifications: ?go=tasks | showings | lead:L-0012 (also sent by the app's background script when the app is already open). */
  let goPending=(()=>{const m=/[?&]go=([^&#]+)/.exec(location.search);return m?decodeURIComponent(m[1]):'';})();
  function goLink(go){if(!go)return;const u=MockAPI.currentUser&&MockAPI.currentUser();if(!u||u.role!=='admin'){goPending=go;return;}goPending='';
    try{history.replaceState(null,'',location.pathname+location.search.replace(/[?&]go=[^&#]*/,'').replace(/^&/,'?')+location.hash);}catch{}
    if(state.route!=='admin')open('admin');
    setTimeout(()=>{const click=(k)=>{const x=document.createElement('button');Object.assign(x.dataset,k);x.hidden=true;(document.querySelector('.adm-side')||document.body).appendChild(x);x.click();x.remove();};
      if(go.startsWith('lead:')){click({action:'adm-tab',tab:'leads'});setTimeout(()=>click({action:'crm-open',id:go.slice(5)}),300);}
      else click({action:'adm-tab',tab:go==='showings'?'showings':go==='tasks'?'tasks':'overview'});},350);}
  if(navigator.serviceWorker)navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&e.data.type==='sos-go'){const m=/[?&]go=([^&#]+)/.exec(e.data.url||'');if(m)goLink(decodeURIComponent(m[1]));}});
  /* Home-screen tags, added only for signed-in admins (visitors never get an install prompt for the admin app). */
  function appHead(){if(document.getElementById('appManifest'))return;const u=MockAPI.currentUser&&MockAPI.currentUser();if(!u||u.role!=='admin')return;
    const qa=document.documentElement.classList.contains('env-qa'),s=qa?'-qa':'',add=(tag,attrs)=>{const el=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));document.head.appendChild(el);return el;};
    add('link',{id:'appManifest',rel:'manifest',href:'/app.webmanifest'});
    document.querySelectorAll('link[rel=apple-touch-icon]').forEach(l=>l.href=`/assets/app/apple-touch-icon${s}.png?v=1`);
    add('meta',{name:'apple-mobile-web-app-capable',content:'yes'});add('meta',{name:'mobile-web-app-capable',content:'yes'});
    add('meta',{name:'apple-mobile-web-app-title',content:qa?'SOS QA':'SOS Admin'});add('meta',{name:'apple-mobile-web-app-status-bar-style',content:'default'});}
  function admTabbar(late){const tab=A.tab,on=k=>k===tab?'on':'',more=document.documentElement.classList.contains('adm-menu-open');
    const T=[['overview','Today','<path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/>'],['tasks','Tasks','<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>'],['leads','Contacts','<path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 19v-1a4 4 0 0 0-3-3.9M16 2.1a4 4 0 0 1 0 7.8"/>'],['showings','Showings','<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>']];
    return `<nav class="adm-tabbar" aria-label="Admin sections">${T.map(([k,l,svg])=>`<button type="button" data-action="adm-tab" data-tab="${k}"${k==='leads'?' data-crm-view="list"':''} class="${more?'':on(k)}" aria-current="${k===tab&&!more?'page':'false'}"><svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg><span>${l}</span>${k==='tasks'&&late?`<b>${late}</b>`:''}</button>`).join('')}
      <button type="button" data-action="adm-more" class="${more?'on':''}" aria-expanded="${more}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>More</span></button></nav>`;}
  // "More" opens the full admin menu as a sheet; picking a page closes it.
  document.addEventListener('click',e=>{const m=e.target.closest&&e.target.closest('[data-action="adm-more"]');if(m){e.preventDefault();e.stopPropagation();const h=document.documentElement;h.classList.toggle('adm-menu-open');const on=h.classList.contains('adm-menu-open');m.classList.toggle('on',on);m.setAttribute('aria-expanded',on);document.querySelectorAll('.adm-tabbar [data-tab]').forEach(b=>b.classList.toggle('on',!on&&b.dataset.tab===A.tab));return;}
    if(e.target.closest&&e.target.closest('.adm-side [data-action="adm-tab"],.adm-tabbar [data-action="adm-tab"],.adm-side [data-action="sign-out"]'))document.documentElement.classList.remove('adm-menu-open');},true);
  /* Contacts on a phone: one card per contact with stage, follow-up, open tasks and tap-to-call / text / email. */
  const telOf=p=>String(p||'').replace(/[^\d+]/g,'');
  function crmCards(ls,all){const today=MockAPI.localDay(new Date().toISOString()),open=new Map();(MockAPI.getTasks()||[]).filter(t=>t.leadId&&t.status!=='Done').forEach(t=>open.set(t.leadId,(open.get(t.leadId)||0)+1));
    const sh=new Map();(MockAPI.getShowings?MockAPI.getShowings():[]).filter(h=>h.stage==='Showing scheduled'&&String(h.showingAt).slice(0,10)>=today).forEach(h=>sh.set(h.leadId,(sh.get(h.leadId)||0)+1));
    if(!ls.length)return `<p class="crm-empty">${all.length?'No contacts match these filters.':'No contacts yet.'}</p>`;
    return `<div class="cm-list">${ls.slice(0,A.cmMore?ls.length:60).map(l=>{const n=open.get(l.id)||0,late=l.nextFollowUp&&l.nextFollowUp<today,tel=telOf(l.phone);
      return `<article class="cm-card"><button type="button" class="cm-main" data-action="crm-open" data-id="${esc(l.id)}">
          <span class="cm-av">${esc(initials(l.name||l.email||'?'))}</span>
          <span class="cm-txt"><b>${esc(l.name||l.email||l.id)}${l.starred?' <i class="cm-star">★</i>':''}</b>
            <small><span class="crm-stage-pill st-${slug(l.status)}">${esc(l.status)}</span>${l.contactType==='Client'?' <span class="crm-reg crm-client">Client</span>':''} <span class="cm-heat h-${slug(l.heat||'')}">${esc(l.heat||'')} ${l.score||''}</span></small>
            <small class="cm-sub">${l.nextFollowUp?`<span class="${late?'late':''}">${late?'Follow-up overdue':'Follow-up'} ${esc(fmtDay(l.nextFollowUp))}</span>`:''}${n?`<span>${n} open task${n===1?'':'s'}</span>`:''}${sh.get(l.id)?`<span>📅 ${sh.get(l.id)} showing${sh.get(l.id)===1?'':'s'}</span>`:''}<span class="adm-muted">${esc(l.id)}</span></small></span></button>
        <span class="cm-acts">${tel?`<a href="tel:${esc(tel)}" aria-label="Call ${esc(l.name||'')}">📞</a><a href="sms:${esc(tel)}" aria-label="Text ${esc(l.name||'')}">💬</a>`:''}${l.email?`<a href="mailto:${esc(l.email)}" aria-label="Email ${esc(l.name||'')}">✉️</a>`:''}</span></article>`;}).join('')}</div>
      ${ls.length>60&&!A.cmMore?`<button type="button" class="adm-mini ghost cm-more" data-action="tm-cmore">Show all ${ls.length}</button>`:''}`;}
  /* Tasks on a phone: cards grouped by when they're due, with a tap-to-finish circle and a + button. */
  function taskCards(ls,all,editing,leadOf){const R=tbRanges(),today=taskToday(),cur=editing||(A.taskEdit&&A.taskEdit!=='new'?all.find(t=>t.id===A.taskEdit):null);
    const groups=R.map(r=>({...r,tasks:ls.filter(t=>t.status!=='Done'&&(r.k==='overdue'?r.fn(t):!(t.dueDate&&t.dueDate<today)&&r.fn(t)))})).filter(g=>g.tasks.length);
    const done=ls.filter(t=>t.status==='Done');
    const card=t=>{const ld=leadOf(t),d=richText(t.description||'').replace(/\s+/g,' ').trim();return `<article class="tm-card${t.status==='Done'?' tk-done':''}${A.taskEdit===t.id?' is-open':''}">
      <button type="button" class="tm-check" data-action="tm-done" data-id="${esc(t.id)}" aria-label="${t.status==='Done'?'Mark not done':'Mark done'}: ${esc(t.task)}" aria-pressed="${t.status==='Done'}">${t.status==='Done'?'✓':''}</button>
      <button type="button" class="tm-body" data-action="adm-task-edit" data-id="${esc(t.id)}"><b>${esc(t.task)}</b>${d?`<small>${esc(d.slice(0,110))}${d.length>110?'…':''}</small>`:''}
        <span class="tm-meta"><span class="tk-pri pri-${slug(t.priority)}">P${esc(t.priority)}</span><span class="tm-due">${taskDue(t)}</span>${t.status!=='Not started'&&t.status!=='Done'?`<span class="tm-st">${esc(t.status)}</span>`:''}${ld?`<span class="tm-lead">${esc(ld.name||ld.email)}</span>`:''}</span></button></article>`;};
    return `${cur?`<div class="tm-form">${taskForm(cur)}</div>`:''}
      <div class="tm-list">${groups.map(g=>`<section class="tm-group"><h3 style="--c:${g.color}">${esc(g.l)} <span>${g.tasks.length}</span></h3>${g.tasks.map(card).join('')}</section>`).join('')||'<p class="crm-empty">No open tasks match.</p>'}
      ${done.length?`<details class="tm-group tm-donegrp"><summary>Done <span>${done.length}</span></summary>${done.slice(0,50).map(card).join('')}</details>`:''}</div>
      <button type="button" class="tm-fab" data-action="adm-task-edit" data-id="new" aria-label="Add a task">+</button>`;}
  function adminView(){const u=MockAPI.currentUser();if(!u&&MockAPI.sessionPending&&MockAPI.sessionPending())return `<section class="acct">${loadingBox('Checking your sign-in…')}</section>`;if(!u)return authView('The admin dashboard needs an admin sign-in. Use the admin account below.');
    if(u.role!=='admin')return `<section class="acct"><div class="adm-denied"><h1>Admins only.</h1><p>You are signed in as ${esc(u.email)}, which is a buyer account.</p><button class="studio-btn" data-action="sign-out">Sign out and switch account</button></div></section>`;
    const tabs=ADM_TABS(),newReview=MockAPI.getReview().filter(r=>r.review_status==='New').length,autoErrors=MockAPI.getAutomationErrors().length,newLeads=MockAPI.getLeads().filter(l=>l.status==='New').length,lateTasks=MockAPI.getTasks().filter(taskOverdue).length,valErrors=valCount();
    const title=(tabs.find(x=>x[0]===A.tab)||[])[1]||'Admin';
    if(!A.scanStarted){A.scanStarted=true;setTimeout(async()=>{const res=await MockAPI.runDetection();rvSummary(res,true);if(state.route==='admin'&&!A.cfgDirty.size)paint();},0);}
    return admTabbar(lateTasks)+`<section class="adm"><aside class="adm-side"><div class="adm-me"><span class="hdr-avatar">${esc(initials(u.name))}</span><span><b>${esc(u.name)}</b><small>Administrator</small></span></div>${(navBadge=k=>k==='buildrates'?((MockAPI.getBuilderRates&&MockAPI.getBuilderRates()||{offers:[]}).offers.filter(o=>o.status==='New').length):k==='refi'?((rfData()||{}).summary||{}).hot||0:k==='crm-leads'?newLeads:k==='review'?newReview:k==='config'?autoErrors:k==='tasks'?lateTasks:k==='validation'?valErrors:0,navArranged(tabs,(k,l,i)=>{const b=navBadge(k),late=k==='config'||k==='tasks'||k==='validation';
        const what=k==='arrange'?'data-action="nav-arrange"':k.startsWith('crm-')?`data-action="adm-tab" data-tab="leads" data-crm-view="${k==='crm-leads'?'list':k.slice(4)}"`:`data-action="adm-tab" data-tab="${k}"`;
        return `<button ${what} class="${navActive(k)?'on':''}">${i}<span>${l}</span>${b?`<b${late?' class="late"':''}>${b}</b>`:''}</button>`;}))}<button class="adm-out" data-action="sign-out">${ICON.out}<span>Sign Out</span></button></aside>
      <div class="adm-main"><header class="adm-top"><div><span class="studio-eyebrow">ADMIN · DATABASE</span><h1>${title}</h1></div><div class="adm-top-actions">${A.tab==='overview'?`<div class="adm-range" role="group" aria-label="Date range">${[7,30,90].map(d=>`<button data-action="adm-range" data-d="${d}" class="${A.range===d?'on':''}">${d} days</button>`).join('')}</div>`:''}${A.tab==='listings'?`<button class="adm-mini" data-action="adm-export" data-coll="listings">Export CSV</button>`:''}${pullStamp()}<button class="adm-mini" data-action="rv-pull">Pull latest data</button><button class="adm-mini" data-go="search">View site ↗</button></div></header><div id="admBody">${A.tab==='overview'?amCard():''}${admBody()}</div>
      <p class="adm-foot">${DataPorts.mode==='database'?'Connected to the database. Assumable edits, users, leads, favorites, searches, alerts, and traffic are saved there. Listing facts come from the Trestle feed.':'The database is not connected. Listing facts still come from the Trestle feed.'}</p></div></section>`;}
  /* ===== Admin tables: click a header to sort, drag a header edge to resize =====
     Works on every table.adm-table. Sort and widths are remembered per table, so they
     survive repaints. Click a header three times to go back to the original order.
     Double-click a resize handle to reset that table's column widths. */
  const TBL={sort:(()=>{try{return JSON.parse(localStorage.getItem('sos-tbl-sort')||'{}');}catch{return {};}})()};
  const tblKey=t=>(A.tab||'admin')+':'+[...t.classList].filter(c=>c!=='adm-table'&&c!=='is-resized').join('.')+':'+t.querySelectorAll('thead th').length;
  const tblSaveSort=()=>{try{localStorage.setItem('sos-tbl-sort',JSON.stringify(TBL.sort));}catch{}};
  const tblWidths=k=>{try{return JSON.parse(localStorage.getItem('sos-colw:'+k)||'null');}catch{return null;}};
  const MONTHS={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
  function tblValue(td){if(!td)return null;
    if(td.dataset.sort!=null&&td.dataset.sort!=='')return /^-?\d+(\.\d+)?$/.test(td.dataset.sort)?Number(td.dataset.sort):td.dataset.sort.toLowerCase();
    const sel=td.querySelector('select');let s=sel?(sel.selectedOptions[0]?.textContent||sel.value):(td.querySelector('input[type=checkbox]')?(td.querySelector('input[type=checkbox]').checked?'1':'0'):td.textContent);
    s=String(s||'').replace(/\s+/g,' ').trim();if(!s||s==='—'||s==='-')return null;
    const rel=s.match(/^(just now)|^(\d+)\s*(min|h|d)\s+ago/i);if(rel)return rel[1]?0:-Number(rel[2])*({min:1,h:60,d:1440}[rel[3].toLowerCase()]);
    if(/^\d{4}-\d{2}-\d{2}/.test(s))return Date.parse(s);
    const md=s.match(/(?:^|\s|·)\s*([A-Za-z]{3})[a-z]*\.? (\d{1,2})(?:, (\d{4}))?/);if(md&&MONTHS[md[1].toLowerCase()]!=null){const y=md[3]?Number(md[3]):new Date().getFullYear();return new Date(y,MONTHS[md[1].toLowerCase()],Number(md[2])).getTime();}
    const num=s.match(/^[-+]?\$?\s?[\d,]+(\.\d+)?\s?%?$/);if(num)return Number(s.replace(/[^\d.-]/g,''));
    return s.toLowerCase();}
  function tblSort(table,col,dir){const body=table.tBodies[0];if(!body)return;
    if(table.dataset.partial==='1'&&table.classList.contains('pc-table')){A.pcAllRows=true;const r=$('#pcResults');const t2=r&&(r.innerHTML=pcRows(),r.querySelector('table.pc-table'));if(t2&&t2.dataset.partial!=='1')return tblSort(t2,col,dir);return;}
    const rows=[...body.rows],sections=[],pinned=[];let cur=null,last=null;
    rows.forEach(r=>{const one=r.cells.length===1&&r.cells[0].colSpan>1;
      if(r.classList.contains('tk-group')){cur={head:r,blocks:[]};sections.push(cur);last=null;return;}
      if(one||r.classList.contains('adm-edit-row')){if(last)last.rows.push(r);else pinned.push(r);return;}
      if(!cur){cur={head:null,blocks:[]};sections.push(cur);}
      last={rows:[r],orig:Number(r.dataset.tblOrig||0),val:tblValue(r.cells[col])};cur.blocks.push(last);});
    const cmp=(a,b)=>{if(!dir)return a.orig-b.orig;const x=a.val,y=b.val;if(x==null&&y==null)return a.orig-b.orig;if(x==null)return 1;if(y==null)return -1;
      const c=typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),undefined,{numeric:true});return (c||a.orig-b.orig)*(c?dir:1);};
    const frag=document.createDocumentFragment();pinned.forEach(r=>frag.appendChild(r));
    sections.forEach(s=>{if(s.head)frag.appendChild(s.head);s.blocks.sort(cmp).forEach(b=>b.rows.forEach(r=>frag.appendChild(r)));});
    body.appendChild(frag);
    [...table.tHead.rows[0].cells].forEach((th,i)=>{if(th.dataset.sortable)th.setAttribute('aria-sort',i===col&&dir?(dir>0?'ascending':'descending'):'none');});}
  function tblApplyWidths(table,ws){const ths=[...table.tHead.rows[0].cells];if(!ws||ws.length!==ths.length)return;
    ths.forEach((th,i)=>{th.style.width=ws[i]+'px';});table.style.width=ws.reduce((a,b)=>a+b,0)+'px';table.classList.add('is-resized');}
  /* Column layout for admin tables: drag a heading to move the column; the Columns menu shows or hides columns.
     Without a saved choice a table shows its first 10 columns (columns with no heading, such as checkboxes and
     action buttons, always show and do not count). Saved per table in this browser. */
  const TBL_MAX=10;
  const tblColPrefs=k=>{try{return JSON.parse(localStorage.getItem('sos-tbl-cols:'+k)||'null');}catch{return null;}};
  const tblSaveCols=(k,v)=>{try{if(v)localStorage.setItem('sos-tbl-cols:'+k,JSON.stringify(v));else localStorage.removeItem('sos-tbl-cols:'+k);localStorage.removeItem('sos-colw:'+k);}catch{}};
  function tblLabels(table){const seen={};return [...table.tHead.rows[0].cells].map((th,i)=>{if(!th.dataset.col){const t=th.textContent.trim();if(!t)th.dataset.col='#'+i;else{seen[t]=(seen[t]||0)+1;th.dataset.col=seen[t]>1?t+' ('+seen[t]+')':t;}}return th.dataset.col;});}
  function tblPlan(table,key){const labels=tblLabels(table),n=labels.length,pref=tblColPrefs(key)||{};
    const fixed=l=>l.startsWith('#');
    let order=Array.isArray(pref.order)?[...pref.order.filter(l=>labels.includes(l)),...labels.filter(l=>!pref.order.includes(l))]:labels.slice();
    // Columns without a heading stay at their edge (first or last).
    const lead=labels.filter((l,i)=>fixed(l)&&i<n/2),tail=labels.filter((l,i)=>fixed(l)&&i>=n/2);
    order=[...lead,...order.filter(l=>!lead.includes(l)&&!tail.includes(l)),...tail];
    const data=order.filter(l=>!fixed(l));
    const hidden=new Set(Array.isArray(pref.hidden)?pref.hidden.filter(l=>labels.includes(l)):data.slice(TBL_MAX));
    return {labels,order,data,hidden};}
  function tblApplyLayout(table,key){const plan=tblPlan(table,key),cur=plan.labels,n=cur.length,perm=plan.order.map(l=>cur.indexOf(l));
    const rows=[...table.querySelectorAll(':scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr')];
    rows.forEach(r=>{if(r.cells.length!==n)return;const cells=[...r.cells];if(perm.some((p,i)=>p!==i))perm.forEach(p=>r.appendChild(cells[p]));});
    const hide=[...table.tHead.rows[0].cells].map(th=>plan.hidden.has(th.dataset.col));
    rows.forEach(r=>{if(r.cells.length!==n)return;[...r.cells].forEach((c,i)=>c.classList.toggle('col-off',hide[i]));});
    // An edit or note row spans the visible columns.
    rows.forEach(r=>{if(r.cells.length===1&&r.cells[0].colSpan>1)r.cells[0].colSpan=n-hide.filter(Boolean).length;});
    tblColsBar(table,key,plan);return plan;}
  function tblColsBar(table,key,plan){const host=table.closest('.adm-table-wrap')||table,old=host.previousElementSibling;
    if(old&&old.classList.contains('tbl-cols'))old.remove();
    if(plan.data.length<1)return;
    const shown=plan.data.filter(l=>!plan.hidden.has(l)).length,open=TBL.colsOpen===key;
    const bar=document.createElement('div');bar.className='tbl-cols';
    bar.innerHTML=`<span class="tbl-count" aria-live="polite">${tblCountHtml(table,key)}</span><button type="button" class="adm-mini tbl-cols-btn" aria-expanded="${open}">Columns · ${shown} of ${plan.data.length} shown</button><small class="adm-muted">Drag a column heading to move it. Drag the line at its right edge to make it wider or narrower (double-click the line to reset).</small>
      ${open?`<div class="tbl-cols-pop" role="group" aria-label="Choose columns"><ul>${plan.data.map((l,i)=>`<li><label><input type="checkbox" data-col="${esc(l)}" ${plan.hidden.has(l)?'':'checked'}> ${esc(l)}</label><span><button type="button" class="adm-mini" data-move="-1" data-col="${esc(l)}" ${i?'':'disabled'} aria-label="Move ${esc(l)} left">↑</button><button type="button" class="adm-mini" data-move="1" data-col="${esc(l)}" ${i<plan.data.length-1?'':'disabled'} aria-label="Move ${esc(l)} right">↓</button></span></li>`).join('')}</ul>
        <div class="tbl-cols-foot"><button type="button" class="adm-link" data-cols="all">Show all</button><button type="button" class="adm-link" data-cols="ten">First 10</button><button type="button" class="adm-link" data-cols="reset">Reset order and columns</button></div></div>`:''}`;
    host.parentNode.insertBefore(bar,host);
    if(open)setTimeout(()=>{const away=e=>{if(bar.isConnected&&bar.contains(e.target))return;document.removeEventListener('click',away,true);if(TBL.colsOpen===key){TBL.colsOpen=null;if(bar.isConnected)tblColsBar(table,key,tblPlan(table,key));}};document.addEventListener('click',away,true);},0);
    const save=(order,hidden)=>{tblSaveCols(key,{order,hidden:[...hidden]});tblRelayout(table,key);};
    bar.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;e.stopPropagation();
      if(t.classList.contains('tf-clear')){delete TBL.filt[key];table.tHead.querySelectorAll('[data-tf]').forEach(x=>{x.value='';});tfApply(table,key);return;}
      if(t.classList.contains('tbl-cols-btn')){TBL.colsOpen=open?null:key;tblColsBar(table,key,tblPlan(table,key));return;}
      const p=tblPlan(table,key);
      if(t.dataset.move){const d=p.data.slice(),i=d.indexOf(t.dataset.col),j=i+Number(t.dataset.move);if(j<0||j>=d.length)return;[d[i],d[j]]=[d[j],d[i]];save(d,p.hidden);return;}
      if(t.dataset.cols==='all')save(p.data,new Set());else if(t.dataset.cols==='ten')save(p.data,new Set(p.data.slice(TBL_MAX)));else if(t.dataset.cols==='reset'){tblSaveCols(key,null);tblRelayout(table,key);}});
    bar.addEventListener('change',e=>{const c=e.target.closest('input[data-col]');if(!c)return;e.stopPropagation();const p=tblPlan(table,key),h=new Set(p.hidden);if(c.checked)h.delete(c.dataset.col);else h.add(c.dataset.col);
      if(h.size>=p.data.length){c.checked=true;return;}save(p.data,h);});
    bar.addEventListener('input',e=>e.stopPropagation());}
  /* After a column change: reset widths (they follow column positions), lay out again, keep the sort. */
  function tblRelayout(table,key){[...table.tHead.rows[0].cells].forEach(x=>{x.style.width='';});table.style.width='';table.classList.remove('is-resized');
    tblApplyLayout(table,key);const st=TBL.sort[key];if(st){const i=tblSortIndex(table,st);if(i>=0)tblSort(table,i,st.dir);}}
  const tblSortIndex=(table,st)=>{const ths=[...table.tHead.rows[0].cells];if(st.label){const i=ths.findIndex(th=>th.dataset.col===st.label);return i;}return st.col<ths.length?st.col:-1;};
  function tblDrag(table,key){const ths=[...table.tHead.rows[0].cells];let from=null;
    ths.forEach(th=>{if(th.dataset.col.startsWith('#'))return;th.draggable=true;th.classList.add('th-drag');
      th.addEventListener('dragstart',e=>{if(table._grip){e.preventDefault();return;}from=th.dataset.col;e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',from);}catch{}th.classList.add('is-dragging');});
      th.addEventListener('dragend',()=>{from=null;ths.forEach(x=>x.classList.remove('is-dragging','drop-before','drop-after'));});
      th.addEventListener('dragover',e=>{if(!from||from===th.dataset.col)return;e.preventDefault();const r=th.getBoundingClientRect(),after=e.clientX>r.left+r.width/2;ths.forEach(x=>x.classList.remove('drop-before','drop-after'));th.classList.add(after?'drop-after':'drop-before');});
      th.addEventListener('dragleave',()=>th.classList.remove('drop-before','drop-after'));
      th.addEventListener('drop',e=>{if(!from)return;e.preventDefault();const r=th.getBoundingClientRect(),after=e.clientX>r.left+r.width/2,p=tblPlan(table,key);
        const d=p.data.filter(l=>l!==from);let i=d.indexOf(th.dataset.col);if(i<0)return;if(after)i++;d.splice(i,0,from);from=null;tblSaveCols(key,{order:d,hidden:[...p.hidden]});tblRelayout(table,key);});});
    table.addEventListener('pointerdown',e=>{table._grip=!!e.target.closest('.col-grip');});
    table.addEventListener('pointerup',()=>{table._grip=false;});}
  /* A filter box under every column heading (all admin tables except Price changes, which has its own).
     Type text to match; "blank" finds empty cells, "not blank" the rest; "0" finds zeros; numbers and dates
     also take >, <, >=, <=, = and ranges (100-200, 2026-01-01..2026-06-30). Kept while the page is open. */
  TBL.filt=TBL.filt||{};
  const TF_BLANK=/^\(?(blank|blanks|empty)\)?$/i,TF_NOTBLANK=/^(not\s*blank|!blank|non[-\s]?blank|not\s*empty)$/i;
  const tfIsBlank=t=>/^(|—|–|-|…|n\/a|none)$/i.test(String(t).trim());
  function tfNum(cell,text){const ds=cell.dataset.sort;if(ds!=null&&ds!==''&&!isNaN(Number(ds)))return Number(ds);
    const t=String(text).replace(/[−–]/g,'-').replace(/[$,%\s]/g,'');return /^-?\d+(\.\d+)?$/.test(t)?Number(t):null;}
  /* Drop-down filters (Dec 25, 2026): date columns get date ranges, columns with a short list of repeated values
     (status, type, yes/no…) get that list. Other columns keep the text box. */
  const TF_DATE=/^\d{4}-\d{2}-\d{2}/;
  const tfKey=td=>{const lead=td.firstChild;if(lead&&lead.nodeType===3&&lead.textContent.trim())return lead.textContent.replace(/\s+/g,' ').trim();const el=td.firstElementChild;const t=(el&&!/^(INPUT|BUTTON|SELECT|IMG)$/.test(el.tagName)?el.innerText:td.innerText)||'';return t.replace(/\s+/g,' ').trim();};
  const tfAgo=n=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('en-CA');};
  function tfKind(table,ci){const n=table.tHead.rows[0].cells.length;const cells=[...table.tBodies[0].rows].filter(r=>r.cells.length===n&&!r.querySelector('.adm-empty')).map(r=>r.cells[ci]).filter(Boolean);
    if(cells.length<2)return null;const filled=cells.filter(c=>!tfIsBlank(c.innerText));
    const dates=cells.filter(c=>TF_DATE.test(String(c.dataset.sort||''))).length,sorted=cells.filter(c=>c.dataset.sort!=null&&c.dataset.sort!=='').length;
    if(dates&&(dates>=filled.length*0.8||dates>=sorted*0.8)){const today=new Date().toLocaleDateString('en-CA');
      return {type:'date',blank:cells.length>dates,future:cells.some(c=>String(c.dataset.sort||'').slice(0,10)>today)};}
    /* Number columns with gaps (Turnkey rent, Dec 27, 2026): "Has an amount", "No amount" and a few ranges. */
    const nums=cells.map(c=>c.dataset.sort!=null&&c.dataset.sort!==''&&!isNaN(Number(c.dataset.sort))?Number(c.dataset.sort):null);
    const have=nums.filter(v=>v!=null);
    if(have.length&&have.length<cells.length&&cells.every(c=>c.dataset.sort!=null)){const s=[...have].sort((a,b)=>a-b),q=p=>s[Math.min(s.length-1,Math.floor(s.length*p))];
      const nice=v=>{const m=Math.pow(10,Math.max(0,Math.floor(Math.log10(Math.abs(v)||1))-1));return Math.round(v/m)*m;};
      const cuts=[...new Set([q(.25),q(.5),q(.75)].map(nice))].filter(v=>v>s[0]&&v<=s[s.length-1]);
      return {type:'num',cuts,money:cells.some(c=>/\$/.test(c.innerText)),pct:cells.some(c=>/%/.test(c.innerText))};}
    const vals=cells.map(tfKey),ne=vals.filter(v=>!tfIsBlank(v)),set=[...new Set(ne)];
    if(set.length&&set.length<=15&&set.length<ne.length&&set.every(v=>v.length<=40&&!/^[\s$\d,.%−–+-]+$/.test(v)))return {type:'pick',values:set.sort((a,b)=>a.localeCompare(b)),blank:ne.length<vals.length};
    return null;}
  function tfSelect(l,cur,k){const opt=(v,t)=>`<option value="${esc(v)}" ${v===cur?'selected':''}>${esc(t)}</option>`;
    const fmt=v=>k.money?usd(v):Number(v).toLocaleString('en-US')+(k.pct?'%':'');
    const list=k.type==='num'?[['@has','Has an amount'],['@none','No amount'],...k.cuts.map((c,i)=>i===0?['@lt:'+c,'Under '+fmt(c)]:['@rng:'+k.cuts[i-1]+':'+c,fmt(k.cuts[i-1])+' – '+fmt(c)]),...(k.cuts.length?[['@ge:'+k.cuts[k.cuts.length-1],fmt(k.cuts[k.cuts.length-1])+' and up']]:[])]
      :k.type==='date'?[['@has','Has a date'],...(k.future?[['@next30','Next 30 days'],['@next90','Next 90 days'],['@next180','Next 6 months'],['@later180','More than 6 months away'],['@past','Already passed']]:[]),['@last7','Last 7 days'],['@last30','Last 30 days'],['@last90','Last 90 days'],['@thisyear','This year'],['@over90','More than 90 days ago']]:k.values.map(v=>['@is:'+v,v]);
    if(k.type==='date'&&k.future)list.splice(6,5);
    if(k.blank)list.push(k.type==='date'?['@none','No date']:['blank','Blank']);if(cur&&!list.some(([v])=>v===cur))list.push([cur,cur.replace(/^@is:/,'')]);
    return `<select data-tf="${esc(l)}" aria-label="Filter ${esc(l)}" class="tf-pick">${opt('','Any')}${list.map(([v,t])=>opt(v,t)).join('')}</select>`;}
  function tfMatch(f,cell){f=String(f||'').trim();if(!f)return true;const text=cell.innerText.replace(/\s+/g,' ').trim();
    if(f.startsWith('@is:'))return tfKey(cell)===f.slice(4);
    {const ds=String(cell.dataset.sort||''),isD=TF_DATE.test(ds),n=ds!==''&&!isNaN(Number(ds))?Number(ds):null;
      if(f==='@has')return isD||n!=null;if(f==='@none')return !isD&&n==null;
      let m=f.match(/^@(lt|ge):(-?[\d.]+)$/);if(m)return n!=null&&(m[1]==='lt'?n<+m[2]:n>=+m[2]);
      m=f.match(/^@rng:(-?[\d.]+):(-?[\d.]+)$/);if(m)return n!=null&&n>=+m[1]&&n<+m[2];
      const day=n2=>{const d=new Date();d.setDate(d.getDate()+n2);return d.toLocaleDateString('en-CA');},d10=ds.slice(0,10);
      m=f.match(/^@next(\d+)$/);if(m)return isD&&d10>=day(0)&&d10<=day(+m[1]);
      m=f.match(/^@later(\d+)$/);if(m)return isD&&d10>day(+m[1]);
      if(f==='@past')return isD&&d10<day(0);}
    if(/^@(last\d+|over\d+|thisyear)$/.test(f)){const ds=String(cell.dataset.sort||'').slice(0,10);if(!TF_DATE.test(ds))return false;
      const m=f.match(/^@(last|over)(\d+)$/);if(m)return m[1]==='last'?ds>=tfAgo(+m[2]):ds<tfAgo(+m[2]);return ds>=new Date().getFullYear()+'-01-01';}
    if(TF_BLANK.test(f))return tfIsBlank(text);
    if(TF_NOTBLANK.test(f))return !tfIsBlank(text);
    const num=tfNum(cell,text),g=f.replace(/[$,%\s]/g,'').replace(/[−–]/g,'-');
    if(/^=?0(\.0+)?$/.test(g))return num===0;
    const ds=String(cell.dataset.sort||''),date=/^\d{4}-\d{2}-\d{2}/.test(ds)?ds.slice(0,10):/^\d{4}-\d{2}-\d{2}/.test(text)?text.slice(0,10):'';
    const D='(\\d{4}-\\d{2}(?:-\\d{2})?)',N='(-?\\d+(?:\\.\\d+)?)';let m;
    if(date){if((m=f.match(new RegExp('^'+D+'\\s*(?:\\.\\.|to)\\s*'+D+'$','i'))))return date>=m[1]&&date.slice(0,m[2].length)<=m[2];
      if((m=f.match(new RegExp('^(>=|<=|>|<|=)\\s*'+D+'$')))){const x=m[2],w=date.slice(0,x.length);return m[1]==='>'?w>x:m[1]==='<'?w<x:m[1]==='>='?w>=x:m[1]==='<='?w<=x:w===x;}}
    if((m=g.match(new RegExp('^'+N+'(?:-|to|\\.\\.)'+N+'$','i'))))return num!=null&&num>=Math.min(+m[1],+m[2])&&num<=Math.max(+m[1],+m[2]);
    if((m=g.match(new RegExp('^(>=|<=|>|<|=)'+N+'$'))))return num!=null&&(m[1]==='>'?num>+m[2]:m[1]==='<'?num<+m[2]:m[1]==='>='?num>=+m[2]:m[1]==='<='?num<=+m[2]:num===+m[2]);
    if(/^-?\d+(\.\d+)?$/.test(g)&&num!=null&&String(num).includes(g))return true;
    return text.toLowerCase().includes(f.toLowerCase());}
  function tfRow(table,key){if(table.classList.contains('pc-table')||table.tHead.rows.length>1)return;const labels=tblLabels(table);
    if(labels.filter(l=>!l.startsWith('#')).length<2)return;const f=TBL.filt[key]||{};
    const tr=document.createElement('tr');tr.className='tbl-frow';
    tr.innerHTML=labels.map((l,i)=>{if(l.startsWith('#'))return '<td></td>';const k=tfKind(table,i);return k?`<td>${tfSelect(l,f[l]||'',k)}</td>`:null;}).map((html,i)=>html!==null?html:(l=>`<td><input data-tf="${esc(l)}" value="${esc(f[l]||'')}" placeholder="Filter" aria-label="Filter ${esc(l)}" autocomplete="off" title="Type text, blank, not blank, 0, >100, 100-200 or >2026-01-01"></td>`)(labels[i])).join('');
    table.tHead.appendChild(tr);
    tr.addEventListener('input',e=>{const el=e.target.closest('[data-tf]');if(!el)return;e.stopPropagation();const k=tblKey(table);TBL.filt[k]=TBL.filt[k]||{};
      if(el.value.trim())TBL.filt[k][el.dataset.tf]=el.value;else delete TBL.filt[k][el.dataset.tf];tfApply(table,k);});
    tr.addEventListener('change',e=>e.stopPropagation());tr.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});}
  function tfApply(table,key){const f=TBL.filt[key]||{},act=Object.entries(f).filter(([,v])=>String(v).trim());const ths=[...table.tHead.rows[0].cells],n=ths.length;
    const idx=act.map(([l,v])=>[ths.findIndex(th=>th.dataset.col===l),v]).filter(([i])=>i>=0);let shown=0,total=0;
    [...table.tBodies[0].rows].forEach(r=>{if(r.cells.length!==n){r.classList.toggle('tf-hide',!!idx.length&&!r.querySelector('form'));return;}total++;const ok=idx.every(([i,v])=>tfMatch(v,r.cells[i]));r.classList.toggle('tf-hide',!ok);if(ok)shown++;});
    const c=(table.closest('.adm-table-wrap')||table).previousElementSibling?.querySelector?.('.tbl-count');if(c)c.innerHTML=tblCountHtml(table,key);}
  /* "Showing 3 of 50" above every admin table: rows visible after all filters, of the table's full count. */
  function tblCountHtml(table,key){const n=table.tHead.rows[0].cells.length,rows=[...table.tBodies[0].rows].filter(r=>r.cells.length===n&&!r.querySelector('.adm-empty'));
    const shown=rows.filter(r=>!r.classList.contains('tf-hide')).length,total=Number(table.dataset.total)>=0&&table.dataset.total!==''?Number(table.dataset.total):rows.length;
    const f=Object.values(TBL.filt[key]||{}).filter(v=>String(v).trim()).length;
    return `Showing <b>${shown.toLocaleString()}</b> of ${total.toLocaleString()}${f?` · ${f} column filter${f===1?'':'s'} on <button type="button" class="adm-link tf-clear">Clear column filters</button>`:''}`;}
  function tblEnhance(table){if(table.dataset.enh||!table.tHead||!table.tBodies[0])return;table.dataset.enh='1';
    const key=tblKey(table);tfRow(table,key);tblApplyLayout(table,key);const ths=[...table.tHead.rows[0].cells];
    [...table.tBodies[0].rows].forEach((r,i)=>{r.dataset.tblOrig=i;});
    ths.forEach((th,i)=>{
      const label=th.textContent.trim(),interactive=th.querySelector('input,button,select,a');
      if(label&&!interactive){th.dataset.sortable='1';th.setAttribute('aria-sort','none');
        const b=document.createElement('button');b.type='button';b.className='th-sort';b.innerHTML=th.innerHTML+'<span class="th-arrow" aria-hidden="true"></span>';b.title='Sort by '+label;
        th.innerHTML='';th.appendChild(b);
        b.addEventListener('click',()=>{const ci=[...th.parentNode.cells].indexOf(th),st=TBL.sort[key],same=st&&(st.label?st.label===th.dataset.col:st.col===ci),dir=!same?1:st.dir===1?-1:0;if(dir)TBL.sort[key]={col:ci,label:th.dataset.col,dir};else delete TBL.sort[key];tblSaveSort();tblSort(table,ci,dir);});}
      if(i===ths.length-1)return;
      const g=document.createElement('span');g.className='col-grip';g.tabIndex=0;g.setAttribute('role','separator');g.setAttribute('aria-orientation','vertical');g.setAttribute('aria-label','Resize '+(label||'column')+' column');g.title='Drag to resize. Double-click to reset widths.';
      th.appendChild(g);
      const freeze=()=>{if(table.classList.contains('is-resized'))return;const ws=ths.map(x=>Math.round(x.getBoundingClientRect().width));tblApplyWidths(table,ws);};
      const save=()=>{try{localStorage.setItem('sos-colw:'+key,JSON.stringify(ths.map(x=>Math.round(parseFloat(x.style.width)||x.getBoundingClientRect().width))));}catch{}};
      const setW=w=>{const nw=Math.max(48,Math.round(w));th.style.width=nw+'px';table.style.width=ths.reduce((a,x)=>a+(parseFloat(x.style.width)||x.getBoundingClientRect().width),0)+'px';};
      g.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();freeze();const x0=e.clientX,w0=parseFloat(th.style.width);g.setPointerCapture(e.pointerId);table.classList.add('is-resizing');
        const move=ev=>setW(w0+ev.clientX-x0),up=()=>{g.removeEventListener('pointermove',move);g.removeEventListener('pointerup',up);table.classList.remove('is-resizing');save();};
        g.addEventListener('pointermove',move);g.addEventListener('pointerup',up);});
      g.addEventListener('click',e=>e.stopPropagation());
      g.addEventListener('keydown',e=>{if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;e.preventDefault();freeze();setW(parseFloat(th.style.width)+(e.key==='ArrowRight'?16:-16));save();});
      g.addEventListener('dblclick',e=>{e.stopPropagation();try{localStorage.removeItem('sos-colw:'+key);}catch{}ths.forEach(x=>{x.style.width='';});table.style.width='';table.classList.remove('is-resized');});});
    tblApplyWidths(table,tblWidths(key));
    tblDrag(table,key);
    const st=TBL.sort[key];if(st){const i=tblSortIndex(table,st);if(i>=0)tblSort(table,i,st.dir);}
    tfApply(table,key);}
  /* Text boxes marked data-autogrow grow to show all their text (on open and while typing). */
  /* Lead drop-downs (task, closed loan and closed home forms; the task Lead filter): a search box above the list.
     Typing narrows it by name, email or lead ID; with one match that lead is picked. The first option
     (no lead / any lead) and the current choice always stay in the list. */
  function leadSearch(sel){sel.dataset.ls='1';const all=[...sel.options].map(o=>({v:o.value,t:o.textContent,hay:(o.textContent+' '+o.value).toLowerCase()}));if(all.length<6)return;
    const box=document.createElement('input');box.type='search';box.className='lead-search';box.placeholder=sel.dataset.lsPh?sel.dataset.lsPh:sel.classList.contains('rel-lead')?`Search ${all.length-1} contacts to link…`:sel.classList.contains('cob-lead')?`Search ${all.length-1} contacts for the co-borrower…`:sel.name==='spouseId'?`Search ${all.length-1} contacts for the spouse by name, email or ID…`:`Search ${all.length-1} leads by name, email or ID…`;box.setAttribute('aria-label','Search leads');box.autocomplete='off';
    const note=document.createElement('small');note.className='adm-muted lead-search-n';
    sel.parentNode.insertBefore(box,sel);sel.parentNode.insertBefore(note,sel.nextSibling);
    const keep=new Set(all.filter(o=>!o.v||['linked','none'].includes(o.v)).map(o=>o.v));
    const draw=()=>{const words=box.value.toLowerCase().split(/\s+/).filter(Boolean),cur=sel.value;
      const hit=all.filter(o=>keep.has(o.v)||o.v===cur||words.every(w=>o.hay.includes(w)));
      sel.innerHTML=hit.map(o=>`<option value="${esc(o.v)}">${esc(o.t)}</option>`).join('');sel.value=cur;
      const found=hit.filter(o=>o.v&&!keep.has(o.v)&&words.every(w=>o.hay.includes(w)));
      const nn=sel.dataset.lsNoun?sel.dataset.lsNoun:sel.name==='spouseId'||sel.classList.contains('cob-lead')||sel.classList.contains('rel-lead')?'contact':'lead';note.textContent=words.length?(found.length?`${found.length} ${nn}${found.length===1?'':'s'} match`:`No ${nn} matches`):'';
      if(words.length&&found.length===1&&sel.value!==found[0].v){sel.value=found[0].v;sel.dispatchEvent(new Event('change',{bubbles:true}));sel.dispatchEvent(new Event('input',{bubbles:true}));}};
    box.addEventListener('input',e=>{e.stopPropagation();draw();});
    box.addEventListener('change',e=>e.stopPropagation());
    box.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();const first=[...sel.options].find(o=>o.value&&!keep.has(o.value));if(first&&sel.value!==first.value){sel.value=first.value;sel.dispatchEvent(new Event('change',{bubbles:true}));}}});}
  const autoGrow=el=>{if(!el||!el.isConnected||!el.offsetParent)return;el.style.height='auto';el.style.height=(el.scrollHeight+2)+'px';};
  document.addEventListener('input',e=>{if(e.target.matches&&e.target.matches('textarea[data-autogrow]'))autoGrow(e.target);},true);
  /* Unsaved task: typing in a task form marks it; clicking anything outside it (another page, another task, a menu)
     asks before the typing is thrown away. Save and Cancel inside the form work as before. */
  const TASK_FORMS='#admTaskForm,#crmTaskForm';
  const taskNotesPending=f=>String(f.elements.newNote?.value||'').trim()!==''||[...f.querySelectorAll('[name^="note:"]')].some(el=>el.value!==el.defaultValue);
  const taskDirtyForm=()=>[...document.querySelectorAll(TASK_FORMS)].find(f=>f.isConnected&&(f.id==='crmTaskForm'?String(f.elements.task?.value||'').trim():f.dataset.dirty==='1'||taskNotesPending(f)));
  /* Auto-save: a task form saves itself about 3 seconds after the last change (a new task once it has a name).
     Running notes still save with Save, so a half-typed note is never posted. The list refreshes when the form closes. */
  let taskAutoTimer=null;
  const taskMark=e=>{const f=e.target.closest&&e.target.closest('#admTaskForm');if(!f||e.target.closest('.lead-search')&&e.type==='input')return;
    if(String(e.target.name||'').startsWith('note:')||e.target.name==='newNote')return;
    f.dataset.dirty='1';taskAutoState(f,'');clearTimeout(taskAutoTimer);taskAutoTimer=setTimeout(()=>taskAutoSave(f),3000);};
  document.addEventListener('input',taskMark,true);document.addEventListener('change',taskMark,true);
  function taskAutoState(f,msg,bad){let el=f.querySelector('.adm-edit-actions .tk-autosave');if(!el){el=document.createElement('span');el.className='tk-autosave';el.setAttribute('aria-live','polite');f.querySelector('.adm-edit-actions')?.appendChild(el);}
    // The same status shows next to the buttons at the top (read out once, from the bottom one).
    [el,f.querySelector('.tk-autosave-top')].forEach(x=>{if(!x)return;x.textContent=msg;x.classList.toggle('bad',!!bad);});}
  const TASK_KEYS=['task','description','owner','subOwner','priority','frequency','status','dueDate','category','leadId'];
  const taskFormVals=f=>{const d=Object.fromEntries(new FormData(f));d.leadId=d.leadId||'';return Object.fromEntries(TASK_KEYS.filter(k=>k in d||k==='leadId').map(k=>[k,d[k]??'']));};
  /* What to send for an existing task: only the fields changed since the form opened (or last saved). */
  function taskPayload(f){const now=taskFormVals(f);if(!f.dataset.id)return now;let orig={};try{orig=JSON.parse(f.dataset.orig||'{}');}catch{}
    const fields=Object.keys(now).filter(k=>String(now[k]??'').trim()!==String(orig[k]??'').trim());
    return {id:f.dataset.id,...Object.fromEntries(fields.map(k=>[k,now[k]])),fields,orig:Object.fromEntries(fields.map(k=>[k,orig[k]??'']))};}
  async function taskConflict(f,res){feedback(res.error);clearTimeout(taskAutoTimer);if(f)f.dataset.dirty='';await MockAPI.refresh?.();A.taskEdit=res.task?.id||A.taskEdit;paintAdm();}
  async function taskAutoSave(f){if(!f.isConnected||f.dataset.dirty!=='1'||f.dataset.saving==='1')return;
    const d=taskFormVals(f);if(!String(d.task||'').trim()){taskAutoState(f,'Type a task name to save it.');return;}
    const pl=taskPayload(f);if(f.dataset.id&&!pl.fields.length){f.dataset.dirty='';taskAutoState(f,'');return;}
    f.dataset.saving='1';f.dataset.dirty='';taskAutoState(f,'Saving…');
    let res;try{res=await MockAPI.saveTask(pl);}finally{f.dataset.saving='';}
    if(res&&res.conflict){await taskConflict(f,res);return;}
    if(!res||res.ok===false){f.dataset.dirty='1';taskAutoState(f,'Not saved: '+(res&&res.error||'no connection. Your typing is still here.'),true);return;}
    f.dataset.orig=JSON.stringify(Object.fromEntries(TASK_KEYS.map(k=>[k,res.task[k]??''])));
    if(!f.dataset.id){f.dataset.id=res.task.id;A.taskEdit=res.task.id;A.taskCopy=null;f.querySelectorAll('button[type=submit]').forEach(sb=>{sb.textContent='Save task';});}
    f.querySelectorAll('.adm-edit-actions [data-action="adm-task-edit"][data-id=""], .tk-head-acts [data-action="adm-task-edit"][data-id=""]').forEach(c=>{c.textContent='Close';});
    const h=f.querySelector('.tk-history');if(h){const tmp=document.createElement('div');tmp.innerHTML=taskHistory(res.task);h.replaceWith(tmp.firstElementChild);}
    taskAutoState(f,'Saved '+new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}));
    if(res.next)feedback(`Task done. Next one added: ${res.next.task}, due ${fmtDay(res.next.dueDate)}.`);
    if(f.dataset.dirty==='1'){clearTimeout(taskAutoTimer);taskAutoTimer=setTimeout(()=>taskAutoSave(f),3000);}}
  document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#sessionEnded'))return;const f=taskDirtyForm();if(!f)return;const t=e.target.closest&&e.target.closest('button,a,[data-action],[data-tab],[data-go],[data-property]');if(!t)return;
    const isClose=f.id==='admTaskForm'&&t.matches('.adm-edit-actions [data-action="adm-task-edit"][data-id=""]');
    if(!isClose&&(f.contains(t)||t.closest('.tbl-frow,.tbl-cols,.w-tools,.w-bar,.lead-search')))return;
    // Unsaved field changes with a name: save them now, then carry on with the click.
    if(f.id==='admTaskForm'&&f.dataset.dirty==='1'&&String(f.elements.task?.value||'').trim()&&!taskNotesPending(f)){e.preventDefault();e.stopImmediatePropagation();clearTimeout(taskAutoTimer);
      taskAutoSave(f).then(()=>{if(f.dataset.dirty!=='1')t.click();});return;}
    if(isClose&&!taskNotesPending(f)&&f.dataset.dirty!=='1')return;
    const msg=f.id==='crmTaskForm'?'You typed a task here but did not click Add. Discard it?':taskNotesPending(f)?'You typed a running note but did not save it. Discard the note?':'This task has no name yet, so it was not saved. Discard it?';
    if(confirm(msg)){f.dataset.dirty='';clearTimeout(taskAutoTimer);if(f.id==='crmTaskForm'&&f.elements.task)f.elements.task.value='';else{f.querySelectorAll('[name^="note:"],[name="newNote"]').forEach(el=>{el.value=el.defaultValue;});if(!isClose){A.taskEdit=null;A.taskCopy=null;}}return;}
    e.preventDefault();e.stopImmediatePropagation();(f.elements.newNote&&taskNotesPending(f)?f.elements.newNote:f.elements.task||f.querySelector('input,textarea'))?.focus();},true);
  window.addEventListener('beforeunload',e=>{if(!document.querySelector('#sessionEnded')&&taskDirtyForm()){e.preventDefault();e.returnValue='';}});
  /* Two laptops, one account: the admin page reloads the latest data when you come back to it and every minute
     while it is open, so it does not keep working from an old copy. It waits while you are typing or a form is open. */
  let lastFresh=Date.now(),freshening=false;
  const adminBusy=()=>{const ov=document.querySelector('#studioOverlay');if(!ov)return true;const ae=document.activeElement;
    if(ae&&ov.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)&&!ae.closest('.tbl-frow,.adm-filters,.crm-filters'))return true;
    if(taskDirtyForm()||ov.querySelector('#admTaskForm,#admEditForm,#admClosedForm,#admLoanForm,#admVendorForm,#admPartnerForm,#crmAddForm,.w-edit,.adm-nav-arrange'))return true;
    return [...ov.querySelectorAll('form textarea, form input[type=text], form input:not([type])')].some(el=>!el.closest('.tbl-frow,.adm-filters,.crm-filters')&&el.value!==el.defaultValue);};
  async function freshen(){if(freshening||document.hidden||state.route!=='admin'||!MockAPI.isAdminSession?.())return;freshening=true;
    try{await MockAPI.refresh();lastFresh=Date.now();if(!adminBusy()){const sc=root?.scrollTop||0,body=document.querySelector('#admBody'),bs=body?.scrollTop||0;paintAdm();if(root)root.scrollTop=sc;const b2=document.querySelector('#admBody');if(b2)b2.scrollTop=bs;}}
    catch{}finally{freshening=false;}}
  window.addEventListener('focus',()=>{if(Date.now()-lastFresh>10000)freshen();});
  window.addEventListener('sos-session',()=>{refreshAuth();if(root&&(state.route==='account'||state.route==='admin'))paint();});
  /* Shown only when this browser's own sign-in has ended, such as after Sign out or a password reset. */
  window.addEventListener('sos-session-ended',e=>{if(document.querySelector('#sessionEnded'))return;const d=e.detail||{};
    clearTimeout(taskAutoTimer);const el=document.createElement('div');el.id='sessionEnded';el.className='session-ended';el.setAttribute('role','alertdialog');
    el.innerHTML=`<div class="session-ended-box"><h2>You were signed out here</h2><p>Your sign-in on this browser has ended.</p>
      <p class="session-ended-note">Changes already saved are kept. Anything typed after that was not saved; you can still see it behind this box and copy it.</p>
      <div class="session-ended-acts"><button class="adm-mini ghost" data-se="peek">Show the page</button><button class="adm-mini" data-se="again">Sign in again here</button></div></div>`;
    el.addEventListener('click',ev=>{const b=ev.target.closest('[data-se]');if(!b)return;if(b.dataset.se==='again'){location.reload();return;}el.classList.toggle('peek');b.textContent=el.classList.contains('peek')?'Back to message':'Show the page';});
    document.body.appendChild(el);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastFresh>10000)freshen();});
  setInterval(()=>{if(Date.now()-lastFresh>=60000)freshen();},15000);
  const tblScan=()=>{document.querySelectorAll('#studioOverlay table.adm-table:not([data-enh]):not([data-noenh])').forEach(tblEnhance);document.querySelectorAll('#studioOverlay .crm-lead-body:not([data-lay])').forEach(crmLayoutApply);document.querySelectorAll('#studioOverlay .w-screen:not([data-lay])').forEach(boardApply);vwScan();idLinkify();topSaves();document.querySelectorAll('#studioOverlay #pdMap:not([data-on])').forEach(pdMapInit);document.querySelectorAll('#studioOverlay #aslMap:not([data-on])').forEach(aslMapInit);document.querySelectorAll('#crmDetailsForm:not([data-orig])').forEach(f=>{const d=Object.fromEntries(new FormData(f));f.dataset.orig=JSON.stringify(d);});document.querySelectorAll('#admTaskForm:not([data-orig])').forEach(f=>{const id=f.dataset.id,t=id&&MockAPI.getTasks().find(x=>x.id===id);f.dataset.orig=JSON.stringify(t?Object.fromEntries(TASK_KEYS.map(k=>[k,t[k]??''])):{});});document.querySelectorAll('#studioOverlay select[name="leadId"]:not([data-ls]),#studioOverlay select[name="taskLead"]:not([data-ls]),#studioOverlay select[name="spouseId"]:not([data-ls]),#studioOverlay select.cob-lead:not([data-ls]),#studioOverlay select.rel-lead:not([data-ls]),#studioOverlay select.ref-src:not([data-ls])').forEach(leadSearch);document.querySelectorAll('textarea[data-autogrow]').forEach(autoGrow);};
  if(!window.__tblObs){window.__tblObs=true;let pend=false;new MutationObserver(()=>{if(pend)return;pend=true;requestAnimationFrame(()=>{pend=false;tblScan();});}).observe(document.body,{childList:true,subtree:true});}
  function paintAdm(){refMemo=null;const b=$('#admTable');if(b&&A.tab==='listings'){b.innerHTML=listingTable();if(DataPorts.liveFeed)ensureAdminList();return;}if(b&&(A.tab==='leads'||A.tab==='tasks')){const fq=document.activeElement?.closest('#admLeadFilters,#admTaskFilters')?document.activeElement.name:null;b.innerHTML=A.tab==='tasks'?admTasks():admLeads();if(A.tab==='tasks'&&A.taskEdit)taskFormFit();if(fq){const el=b.querySelector(`[name="${fq}"]`);if(el){el.focus();const v=el.value;if(el.setSelectionRange&&el.type!=='select-one')el.setSelectionRange(v.length,v.length);}}return;}paint();}
  function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},0);}
  function toCSV(rows){if(!rows.length)return '';const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))],cell=v=>{const s=Array.isArray(v)?v.map(x=>x&&typeof x==='object'?(x.name?`${x.name}${x.relationship?' ('+x.relationship+')':''}${x.leadId?' '+x.leadId:''}`:JSON.stringify(x)):x).join('; '):v&&typeof v==='object'?JSON.stringify(v):isRich(v)?richText(v):String(v??'');return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};return [keys.join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\n');}
  function normHead(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
  function col(row, names){for(const [k,v] of Object.entries(row)){if(names.includes(normHead(k)))return v;}return '';}
  function parseCsv(text){const lines=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());if(!lines.length)return [];
    const split=line=>{const out=[];let cur='',q=false;for(const ch of line){if(ch==='"'){q=!q;continue;}if(ch===','&&!q){out.push(cur);cur='';continue;}cur+=ch;}out.push(cur);return out.map(s=>s.trim());};
    const headers=split(lines[0]);return lines.slice(1).filter(l=>l.trim()).map(line=>{const cells=split(line),row={};headers.forEach((h,i)=>{row[h]=cells[i]??'';});return row;});}
  function loadSheet(){if(window.XLSX)return Promise.resolve(window.XLSX);return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';s.onload=()=>window.XLSX?resolve(window.XLSX):reject(new Error('The Excel reader did not start.'));s.onerror=()=>reject(new Error('The Excel reader could not be loaded. Check the connection and try again.'));document.head.appendChild(s);});}
  function amountCell(value,label){const raw=String(value??'').trim();if(!raw)return {empty:true};const n=Number(raw.replace(/[$,%\s]/g,'').replace(/,/g,''));if(!Number.isFinite(n))return {error:`${label} must be a number. "${raw}" was rejected.`};if(n<0)return {error:`${label} cannot be negative.`};return {value:n};}
  async function resolveListing(key,num){const hit=matchSource(key,num);if(hit||!DataPorts.liveFeed)return hit;const q=new URLSearchParams(),k=String(key||'').trim(),n=String(num||'').trim().replace(/^GLVAR/i,'');if(k)q.set('key',k);else if(n)q.set('listingId',n);else return null;try{const data=await fetch('/api/listings?'+q).then(r=>r.json());const homes=data&&data.live?DataPorts.homesFrom(data.properties,data.media,data.openHouses):[];return homes[0]||null;}catch{return null;}}
  function matchSource(key,num){const all=sourceHomes(),k=String(key||'').trim().toUpperCase(),n=String(num||'').trim().replace(/^GLVAR/i,'');
    if(k){const hit=all.find(h=>h.listingKey.toUpperCase()===k||h.listingKey.toUpperCase()==='GLVAR'+k.replace(/^GLVAR/,''));if(hit)return hit;}
    if(n){const hit=all.find(h=>String(h.reference)===n||h.listingKey.toUpperCase()==='GLVAR'+n);if(hit)return hit;}
    return null;}
  async function rowsFromFile(file){const name=file.name.toLowerCase();if(name.endsWith('.csv'))return parseCsv(await file.text());const XLSX=await loadSheet();const book=XLSX.read(await file.arrayBuffer(),{type:'array'});const sheet=book.Sheets[book.SheetNames[0]];if(!sheet)return [];return XLSX.utils.sheet_to_json(sheet,{defval:'',raw:false});}
  async function importExcel(file){if(!file)return;A.imports=[{row:'—',label:file.name,state:'wait',detail:'Reading the file…'}];paintAdm();
    let rows;try{rows=await rowsFromFile(file);}catch(err){A.imports=[{row:'—',label:file.name,state:'bad',detail:err.message||'The file could not be read.'}];paintAdm();return;}
    if(!rows.length){A.imports=[{row:'—',label:file.name,state:'bad',detail:'The sheet has no data rows.'}];paintAdm();return;}
    const known=Object.keys(rows[0]).map(normHead);const hasId=known.some(h=>['listing key','listingkey','listing number','listing id','listing no','mls number','mls'].includes(h));
    if(!hasId){A.imports=[{row:'—',label:file.name,state:'bad',detail:'Rejected. The sheet needs a Listing key or Listing number column. Those are the required columns.'}];paintAdm();return;}
    A.imports=[];const seen=new Map();
    for(let i=0;i<rows.length;i++){const raw=rows[i],line=i+2;const key=col(raw,['listing key','listingkey']),num=col(raw,['listing number','listing id','listing no','mls number','mls']),label=(key||num||'Blank row').toString();
      const blank=Object.values(raw).every(v=>String(v??'').trim()==='');if(blank)continue;
      A.imports.push({row:line,label,state:'wait',detail:'Checking this row against the Trestle feed…'});paintAdm();
      const finish=(state,detail)=>{const item=A.imports.find(x=>x.row===line);if(item){item.state=state;item.detail=detail;}paintAdm();};
      if(!String(key).trim()&&!String(num).trim()){finish('bad','Rejected. Listing key or Listing number is required, and this row has neither.');continue;}
      const home=await resolveListing(key,num);
      if(!home){finish('bad',`Rejected. ${label} is not in the Trestle feed. Use a listing key like GLVAR24001 or the listing number from that feed.`);continue;}
      if(seen.has(home.listingKey)){finish('bad',`Rejected. ${home.name} (${home.listingKey}) was already used on row ${seen.get(home.listingKey)}.`);continue;}
      seen.set(home.listingKey,line);
      const flag=String(col(raw,['assumable'])||'').trim().toLowerCase();let assumable=true;
      if(flag){if(['yes','y','true','1'].includes(flag))assumable=true;else if(['no','n','false','0'].includes(flag))assumable=false;else{finish('bad',`Rejected. Assumable must be Yes or No. "${col(raw,['assumable'])}" is not allowed.`);continue;}}
      const rate=amountCell(col(raw,['interest rate','assumable interest rate','rate']),'Interest rate'),balance=amountCell(col(raw,['remaining balance','loan balance','balance']),'Remaining balance'),down=amountCell(col(raw,['down payment','down payment required','down']),'Down payment'),term=amountCell(col(raw,['loan term months','balance loan term','loan term','term months']),'Loan term months');
      const bad=[rate,balance,down,term].find(x=>x.error);if(bad){finish('bad','Rejected. '+bad.error);continue;}
      if(assumable&&rate.empty){finish('bad','Rejected. Interest rate is required when the home stays assumable. Enter a rate like 2.875, or set Assumable to No.');continue;}
      let rental=String(col(raw,['rental restrictions','rental'])||'').trim();
      const pitiRaw=String(col(raw,['monthly payment (piti)','monthly payment','piti'])||'').replace(/[$,\s]/g,'');
      if(pitiRaw&&!(Number(pitiRaw)>0)){finish('bad',`Rejected. Monthly payment (PITI) must be a dollar amount. "${pitiRaw}" is not allowed.`);continue;}
      let nonVa=String(col(raw,['non-va buyers accepted','non va buyers accepted','non-va buyers','non va buyers','non-va buyer acceptable'])||'').trim();
      if(!rental)rental='Not known';else{const hit=['Yes','No','Not known'].find(x=>x.toLowerCase()===rental.toLowerCase());if(!hit){finish('bad',`Rejected. Rental restrictions must be Yes, No, or Not known. "${rental}" is not allowed.`);continue;}rental=hit;}
      if(!nonVa)nonVa='Not known';else{const hit=['Yes','No','Not known'].find(x=>x.toLowerCase()===nonVa.toLowerCase());if(!hit){finish('bad',`Rejected. Non-VA buyers accepted must be Yes, No, or Not known. "${nonVa}" is not allowed.`);continue;}nonVa=hit;}
      let program=String(col(raw,['loan program','program'])||'').trim().toUpperCase();
      if(program&&!['FHA','VA','USDA'].includes(program)){finish('bad',`Rejected. Loan program must be FHA, VA, or USDA. "${col(raw,['loan program','program'])}" is not in the feed choices.`);continue;}
      const patch={replace:true,assumable,assumableRate:rate.empty?'':rate.value,loanBalance:balance.empty?'':balance.value,downPayment:down.empty?'':down.value,rentalRestrictions:rental,nonVaBuyers:nonVa,monthlyPayment:pitiRaw,loanTermMonths:term.empty?'':term.value};
      if(program)patch.loanType=program;
      const res=await MockAPI.updateListing(home.id,patch);
      if(!res||res.ok===false){finish('bad','Rejected. '+(res&&res.error||'The database did not save this row.'));continue;}
      finish('ok',`${home.name} · ${home.listingKey} · ${home.status} on the Trestle feed. ${assumable?'Loan saved.':'Loan removed.'}`);}
    if(!A.imports.length)A.imports=[{row:'—',label:file.name,state:'bad',detail:'The sheet has no filled rows.'}];paintAdm();}
  async function admAction(action,t){if(action==='id-open')return idOpen(t);if(action==='ov-lead'){A.tab='leads';C.view='list';C.add=false;C.dupe=null;crmLoad(t.dataset.id);paint();root.scrollTo({top:0,behavior:'instant'});return true;}
    if(action==='ov-see'){A.tab='leads';C.view='list';C.lead=null;C.data=null;A.crmIns=t.dataset.ins;paint();root.scrollTo({top:0,behavior:'instant'});return true;}
    if(action==='lic-edit'){A.licEdit=!A.licEdit;paintAdm();return true;}
    if(action==='lic-copy'){try{await navigator.clipboard.writeText(t.dataset.v);feedback(`Copied ${t.dataset.v}`);}catch{feedback('Copy did not work in this browser.');}return true;}
    if((action.startsWith('sh-')||action.startsWith('tm-'))&&await shDo(action,t))return true;if(action.startsWith('ref-')&&await refDo(action,t))return true;if(action.startsWith('bk-')&&await bkDo(action,t))return true;if(action.startsWith('br-')&&await brDo(action,t))return true;if(action.startsWith('qm-')&&await qmDo(action,t))return true;if(action.startsWith('nla-')&&await nlaDo(action,t))return true;if(action.startsWith('rf-')&&await rfDo(action,t))return true;if(action.startsWith('rt-')&&await rtDo(action,t))return true;if(action.startsWith('ls-')&&await lsDo(action,t))return true;if(action.startsWith('mb-')&&await mbAction(action,t))return true;if(action.startsWith('ch-')&&await chDo(action,t))return true;if(action.startsWith('rp-')&&await rpDo(action,t))return true;if(action.startsWith('vd-')&&await vdDo(action,t))return true;if(action.startsWith('cl-')&&await clDo(action,t))return true;if(action.startsWith('val-')&&valDo(action,t))return true;if(action.startsWith('nav-')&&navDo(action,t))return true;if(action.startsWith('dd-')&&await ddDo(action,t))return true;if(action.startsWith('gr-')&&await grDo(action,t))return true;if(action.startsWith('cp-')&&await cpDo(action,t))return true;if(action.startsWith('lp-')&&await lpDo(action,t))return true;if(action.startsWith('im-')&&await imDo(action,t))return true;if(action.startsWith('pc-')&&await pcDo(action,t))return true;if(action.startsWith('tr-')&&await trDo(action,t))return true;if(action.startsWith('inv-')&&await invDo(action,t))return true;if(action.startsWith('deal-')&&await dealDo(action,t))return true;if(action.startsWith('nc-')&&ncDo(action,t))return true;if((action.startsWith('crm-')||action==='user-lead')&&await crmDo(action,t))return true;
    if(action==='adm-excel-pick'){$('#admExcel')?.click();return true;}
    if(action==='adm-excel-template'){try{const XLSX=await loadSheet();const rows=[['Listing key','Listing number','Assumable','Interest rate','Remaining balance','Down payment','Rental restrictions','Non-VA buyers accepted','Monthly payment (PITI)','Loan term months','Loan program'],['GLVAR24001','24001','Yes',2.75,598000,177000,'Not known','Yes',3150.25,312,'VA']];const ws=XLSX.utils.aoa_to_sheet(rows);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Assumable');XLSX.writeFile(wb,'assumable-template.xlsx');}catch(err){download('assumable-template.csv','Listing key,Listing number,Assumable,Interest rate,Remaining balance,Down payment,Rental restrictions,Loan term months,Loan program\nGLVAR24001,24001,Yes,2.750,598000,177000,Not known,312,VA\n','text/csv');feedback(err.message||'Downloaded a CSV template instead.');}return true;}
    if(action==='adm-tab'){if(A.tab==='config'&&t.dataset.tab!=='config'&&A.cfgDirty.size&&!confirm('You have unsaved settings. Leave without saving?'))return true;A.cfgDirty.clear();if(A.tab==='menu'&&t.dataset.tab!=='menu'&&A.mbDirty){if(!confirm('You have unsaved menu changes. Leave without saving?'))return true;A.mbDraft=null;A.mbDirty=false;}A.tab=t.dataset.tab;A.edit=null;if(t.dataset.crmView){C.view=t.dataset.crmView;C.lead=null;C.data=null;C.add=false;}if(t.dataset.ver){A.ver=t.dataset.ver;A.assum='yes';}paint();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    if(action==='adm-range'){A.range=Number(t.dataset.d);paint();return true;}
    if(action==='adm-clear'){Object.assign(A,{q:'',city:'',assum:'',loan:'',ver:'',status:'',listPage:1,admList:null});paint();return true;}
    if(action==='adm-edit'){A.edit=t.dataset.id?(/^\d+$/.test(t.dataset.id)?Number(t.dataset.id):t.dataset.id):null;A.forceAssume=t.dataset.assume&&A.edit?A.edit:null;if(!A.edit)A.draft=null;paintAdm();if(A.edit)$('#admEditForm')?.scrollIntoView({block:'nearest',behavior:'smooth'});return true;}
    if(action==='adm-add-field'){const form=t.closest('#admEditForm');if(!form)return true;const name=form.elements.newFieldName.value.trim();if(!name){feedback('A field needs a name.');form.elements.newFieldName.focus();return true;}
      A.draft={id:/^\d+$/.test(form.dataset.id)?Number(form.dataset.id):form.dataset.id,on:form.elements.assumable.checked,data:Object.fromEntries(new FormData(form))};
      const res=await MockAPI.createField({name,type:form.elements.newFieldType.value,category_id:form.elements.newFieldCategory.value});
      if(!res||res.ok===false){feedback(res&&res.error||'The database is not connected.');return true;}
      paintAdm();feedback(`${name} is on this loan. Fill it in, then save.`);return true;}
    if(action==='adm-quick-verify'){const h=MockAPI.listings.find(x=>x.id===Number(t.dataset.id));const res=await MockAPI.updateListing(h.id,{verified:[...new Set([...(h.verified||[]),'Loan verified'])]});paint();feedback(res&&res.ok===false?res.error:`${h.name} marked as loan verified.`);return true;}
    if(action==='adm-reset-listing'){const res=await MockAPI.resetListing(Number(t.dataset.id));A.edit=null;paintAdm();feedback(res&&res.ok===false?res.error:'Listing reverted to its original data.');return true;}
    if(action==='adm-lead-filter'){A.leadSt=t.dataset.st;paintAdm();return true;}
    if(action==='adm-task-view'){A.taskView=['group','board'].includes(t.dataset.view)?t.dataset.view:'full';try{localStorage.setItem('sos-task-view',A.taskView);}catch{}paintAdm();return true;}
    if(action==='adm-task-fold'){A.taskShut=t.dataset.fold==='shut'?new Set([...MockAPI.TASK_CATEGORIES,'No category']):new Set();paintAdm();return true;}
    if(action==='adm-task-group'){const g=t.dataset.group;if(A.taskShut.has(g))A.taskShut.delete(g);else A.taskShut.add(g);paintAdm();return true;}
    if(action==='adm-task-filter'){/* A count box replaces the filters above, so the box and the drop-downs never contradict each other (Dec 21, 2026). */
      Object.assign(A,{taskSt:t.dataset.st,taskDue:'',taskPri:'',taskOwner:'',taskCat:'',taskLead:''});paintAdm();return true;}
    if(action==='dd-fold'){const shut=t.dataset.fold==='shut';$$('details.dd-group').forEach(d=>{d.open=!shut;if(shut)ddShut().add(d.dataset.g);else ddShut().delete(d.dataset.g);});return true;}
    if(action==='adm-task-jump'){Object.assign(A,{tab:'tasks',taskSt:t.dataset.st,taskQ:'',taskPri:'',taskOwner:'',taskCat:'',taskLead:'',taskDue:'',taskEdit:null,edit:null});paint();root.scrollTo({top:0,behavior:'instant'});admTop();return true;}
    if(action==='adm-task-copy'){const src=MockAPI.getTasks().find(x=>x.id===t.dataset.id);if(!src)return true;
      // Copy: open a New task form filled with this task's details (no notes, first status); nothing is saved until Save task.
      A.taskCopy={copyOf:src.task,task:src.task,description:src.description||'',owner:src.owner||'',subOwner:src.subOwner||'',priority:src.priority||'3',frequency:src.frequency||'One-time',status:((MockAPI.dd('task.status','')||MockAPI.TASK_STATUSES).find(x=>x!=='Done')||'Not started'),dueDate:src.dueDate||'',category:src.category||'',leadId:src.leadId||''};
      A.taskEdit='new';paintAdm();const f=$('#admTaskForm');taskFormFit();f?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'});const n=f?.elements.task;if(n){n.focus({preventScroll:true});n.select();}feedback('Copied. Change what you need, then Save task.');return true;}
    if(action==='adm-task-edit'){if(!t.dataset.id&&A.taskFrom&&t.closest('#admTaskForm')){const lead=A.taskFrom;A.taskFrom=null;A.taskEdit=null;A.taskCopy=null;A.taskLead='';A.tab='leads';C.view='list';C.add=false;crmLoad(lead);paint();root.scrollTo({top:0,behavior:'instant'});return true;}
      if(t.dataset.id!==A.taskEdit)A.taskFrom=null;A.taskEdit=t.dataset.id||null;A.taskCopy=null;paintAdm();if(A.taskEdit){const f=$('#admTaskForm');taskFormFit();f?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'});if(A.taskEdit==='new')f?.elements.task.focus({preventScroll:true});}return true;}
    if(action==='adm-task-del'){const task=MockAPI.getTasks().find(x=>x.id===t.dataset.id);if(task&&confirm(`Delete the task "${task.task}"?\n\nIt moves to Recently deleted, where it can be restored for 30 days.`)){const res=await MockAPI.deleteTask(task.id);A.taskEdit=null;A.taskDirty=false;paintAdm();feedback(res&&res.ok===false?res.error:'Task deleted. It can be restored from Recently deleted for 30 days.');}return true;}
    if(action==='task-trash'){A.taskTrash=!A.taskTrash;paintAdm();return true;}
    if(action==='task-restore'){t.disabled=true;const res=await MockAPI.restoreTask(t.dataset.id);paintAdm();feedback(res&&res.ok===false?res.error:`Restored "${res.task?.task||'task'}" to the task list.`);return true;}
    if(action==='adm-del-user'){if(confirm('Remove this user from the database?')){const res=await MockAPI.deleteUser(t.dataset.id);paint();if(res&&res.ok===false)feedback(res.error);}return true;}
    if(action==='adm-coll'){A.coll=t.dataset.coll;paint();return true;}
    if(action==='adm-export'){const d=MockAPI.exportAll()[t.dataset.coll]||[];download(`sos-${t.dataset.coll}.csv`,toCSV(d),'text/csv');feedback(`Exported ${d.length} ${t.dataset.coll} records.`);return true;}
    if(action==='adm-export-json'){const d=MockAPI.exportAll()[t.dataset.coll]||[];download(`sos-${t.dataset.coll}.json`,JSON.stringify(d,null,2),'application/json');return true;}
    if(action==='adm-reset-all'){const v=prompt('This erases users, contacts, saves, tasks and listing edits (a backup is saved first). Type RESET to continue.');if(v==='RESET'){MockAPI.resetDemoData('RESET');feedback('Resetting the database…');}else if(v!=null)feedback('Not reset: type RESET exactly.');return true;}
    if(action==='rv-run'){t.disabled=true;const res=await MockAPI.runDetection();rvSummary(res);paint();return true;}
    if(action==='rv-pull'){if(!confirm('Pull the latest listings now? This also scans assumable homes and turnkey rentals. The website keeps showing the current listings until this pull finishes.'))return true;t.disabled=true;t.innerHTML='<span class="sos-spin" aria-hidden="true"></span> Pulling…';const res=await MockAPI.pullFeed();
      if(res&&res.mock){rvSummary(res);paint();feedback('The live Trestle feed is not connected yet, so the mock feed was scanned instead.');return true;}
      paint();const s=res&&res.summary,homes=s&&s.catalog&&s.catalog.homes;feedback(res&&res.ok===false?res.error:`Data pulled: ${s?.scanned||0} listings checked · ${s?.detected||0} new assumable · ${homes!=null?homes.toLocaleString()+' homes saved for the website':'listing cache updated'}.`);return true;}
    if(action==='rv-filter'){A.rvSt=t.dataset.st;paint();return true;}if(action==='rv-arc'){rvLoadArchive();paint();return true;}
    if(action==='rv-clear-pick'){A.rvPick.clear();paint();return true;}
    if(action==='rv-verify-cancel'){A.rvVerify=null;paint();return true;}
    if(action==='rv-op'||action==='rv-bulk'){const op=t.dataset.op,keys=action==='rv-bulk'?[...A.rvPick]:[t.dataset.key],rows=MockAPI.getReview().filter(r=>keys.includes(r.listing_key));if(!rows.length)return true;
      const label=rows.length===1?(rows[0].address||rows[0].listing_key):rows.length+' listings',extra={},draft=MockAPI.flag('review_and_send_email')==='Yes';
      if(op==='approve'&&action==='rv-op'&&!rows[0].verified){A.rvVerify=rows[0].listing_key;paint();setTimeout(()=>$('#rvVerifyForm [name=program]')?.focus(),0);feedback('Turn on Verified and fill in the loan details first.');return true;}
      if(op==='approve'&&!confirm(`Post ${label} to the website as assumable?`))return true;
      if(op==='reject'){const reason=prompt(`Reject ${label}? Add a reason (optional).`,'');if(reason===null)return true;extra.reason=reason;}
      if(op==='unpublish'&&!confirm(`Take ${label} off the website?`))return true;
      if(op==='email'){const r=rows[0],prod=MockAPI.flag('production')==='Yes',toWho=prod?r.agent_email:`${MockAPI.flag('to_email')} (test mode; the agent is ${r.agent_email})`;if(['Draft created','Sent','Test draft created','Test sent'].includes(r.email_status)&&!confirm(`An email was already ${/Sent/.test(r.email_status)?'sent':'drafted'} on ${when(r.email_sent_at)}. ${draft?'Create another Gmail draft to':'Send another email to'} ${toWho}?`))return true;}
      if(op==='dnc'&&!confirm(`Stop emailing ${rows[0].agent_email}? No more automatic emails will go to this agent.`))return true;
      t.disabled=true;const res=await MockAPI.reviewAction(op,keys,extra);if(action==='rv-bulk')A.rvPick.clear();paint();
      feedback(res&&res.ok===false?res.error:{approve:'Posted to the website.',reject:'Rejected.',unpublish:'Taken off the website.',email:draft?'Gmail draft created.':'Email sent.',dnc:'Added to do not contact.'}[op]);return true;}
    if(action==='cfg-reset'){const f=MockAPI.getFlags().find(x=>x.key===t.dataset.key);if(f&&confirm(`Reset ${f.name} to its default?`)){const res=await MockAPI.resetFlag(f.key);A.cfgDirty.delete(f.key);paint();if(f.key.startsWith('social_'))renderSocial();feedback(res&&res.ok===false?res.error:`${f.name} reset to its default.`);}return true;}
    if(action==='cfg-test-alert'){t.disabled=true;const res=await MockAPI.sendTestAlert();paint();feedback(res&&res.ok===false?res.error:`Test alert sent to ${MockAPI.flag('outreach_email')}.`);return true;}
    if(action==='cfg-gmail-off'){if(confirm('Disconnect Gmail? Agent emails and error alerts stop until you connect again.')){const res=await MockAPI.disconnectGmail();paint();feedback(res&&res.ok===false?res.error:'Gmail disconnected.');}return true;}
    if(action==='cfg-fold'){const open=t.dataset.open==='1';document.querySelectorAll('#studioOverlay [data-cfg-group],#studioOverlay [data-cfg-errors],#studioOverlay [data-cfg-audit]').forEach(d=>{d.open=open;});return;}
    if(action==='cfg-err-dismiss'){const res=await MockAPI.dismissAutomationError(t.dataset.id==='all'?'all':Number(t.dataset.id));paint();if(res&&res.ok===false)feedback(res.error);return true;}
    return false;}
  function admInput(e){if(pcpInput(e))return true;if(brInput(e))return true;if(qmInput(e))return true;if(nlaInput(e))return true;if(ddInput(e))return true;if(rfInput(e))return true;if(mbInput(e))return true;if(rpInput(e))return true;if(pcInput(e))return true;if(invInput(e))return true;if(trInput(e))return true;if(vdInput(e))return true;if(refInput(e))return true;if(shInput(e))return true;if(e.target.dataset&&e.target.dataset.imFile){if(e.type==='change')imFile(e.target);return true;}if(chInput(e))return true;if(lpInput(e))return true;if(cpInput(e))return true;if(clInput(e))return true;if(ncInput(e))return true;if(crmInput(e))return true;if(e.type==='change'&&e.target.dataset.rvVerify){const key=e.target.dataset.rvVerify,on=e.target.checked;
      // Turning Verified on asks for the loan details first (the form below saves them and turns it on).
      if(on){e.target.checked=false;A.rvVerify=key;paint();setTimeout(()=>$('#rvVerifyForm [name=program]')?.focus(),0);return true;}
      MockAPI.reviewAction('verify',[key],{on}).then(res=>{paint();feedback(res&&res.ok===false?res.error:on?'Verified turned on.':'Verified turned off.');});return true;}
    if(e.target.matches('[data-rv-pick],[data-rv-all]')){if(e.type!=='change')return true;if(e.target.matches('[data-rv-all]')){if(e.target.checked)rvRows().forEach(r=>A.rvPick.add(r.listing_key));else A.rvPick.clear();}else{const k=e.target.dataset.rvPick;if(e.target.checked)A.rvPick.add(k);else A.rvPick.delete(k);}paint();return true;}
    if(e.target.dataset.flagToggle){if(e.type!=='change')return true;const f=MockAPI.getFlags().find(x=>x.key===e.target.dataset.flagToggle),v=e.target.checked?'Yes':'No';if(!f)return true;if(f.confirm===v&&!confirm(f.confirmText||`Set ${f.name} to ${v}?`)){e.target.checked=!e.target.checked;return true;}MockAPI.saveFlag(f.key,v).then(res=>{paint();feedback(res&&res.ok===false?res.error:`${f.name} set to ${v}.`);});return true;}
    if(e.target.closest('[data-flag-form]')){A.cfgDirty.add(e.target.closest('[data-flag-form]').dataset.flagForm);e.target.removeAttribute('aria-invalid');return true;}
    const tmf=e.target.closest('#cfgTestMail');if(tmf){const t=A.testMail||(A.testMail={});const n=e.target.name;t[n]=e.target.type==='checkbox'?e.target.checked:e.target.value;if(n==='kind'&&e.type==='change')paint();return true;}
    const rf=e.target.closest('#admReviewFilters,#admCfgFilters');if(rf){if(e.type==='change'&&e.target.type==='text'||A[e.target.name]===e.target.value)return true;A[e.target.name]=e.target.value;paint();const el=$(`#${rf.id} [name="${e.target.name}"]`);el?.focus();if(el?.setSelectionRange&&el.type==='text')el.setSelectionRange(el.value.length,el.value.length);return true;}
if(e.type==='change'&&e.target.dataset.taskStatus){const task=MockAPI.getTasks().find(x=>x.id===e.target.dataset.taskStatus);if(task)MockAPI.patchTask(task,{status:e.target.value}).then(res=>{paintAdm();feedback(res&&res.ok===false?res.error:res&&res.next?`Marked done. Next one added: ${res.next.task}, due ${fmtDay(res.next.dueDate)}.`:`Marked ${e.target.value.toLowerCase()}.`);});return true;}
    const f=e.target.closest('#admListFilters,#admLeadFilters,#admUserFilters,#admTaskFilters');
    // The search box already updated on typing; its change event (fired when it loses focus, e.g. on a click on Edit) must not redraw the table under the click.
    if(f&&e.type==='change'&&e.target.name==='q'&&A[e.target.name]===e.target.value)return true;
    // Admin loan form: keep the calculated down payment in step with the remaining balance.
    if(e.target.name==='loanBalance'&&e.target.closest('#admEditForm')){const dp=e.target.form.elements.downPayment;if(dp)dp.value=downCalc(dp.dataset.price,e.target.value);}
    if(e.target.name==='balance'&&e.target.closest('#rvVerifyForm')){const dp=e.target.form.elements.down;if(dp)dp.value=downCalc(dp.dataset.price,e.target.value);}
    if(f){A[e.target.name]=e.target.value;if(f.id==='admListFilters'&&e.target.name!=='q'){A.listPage=1;A.admList=null;}if(f.id==='admListFilters'&&e.target.name==='q'){clearTimeout(A.qTimer);A.qTimer=setTimeout(()=>{A.listPage=1;A.admList=null;if(state.route==='admin'&&A.tab==='listings')paintAdm();},400);}if(f.id==='admUserFilters'){const n=e.target.name;paint();const el=$(`#admUserFilters [name="${n}"]`);el?.focus();if(el?.setSelectionRange&&el.type==='text')el.setSelectionRange(el.value.length,el.value.length);}else paintAdm();return true;}
    if(e.target.id==='admExcel'){const file=e.target.files&&e.target.files[0];e.target.value='';importExcel(file);return true;}
    if(e.target.matches('[data-assumable-toggle]')){e.target.closest('form')?.querySelectorAll('.adm-assume-body').forEach(n=>{n.hidden=!e.target.checked;});return true;}
    if(e.type==='change'&&e.target.dataset.lead){MockAPI.setLeadStatus(e.target.dataset.lead,e.target.value);paintAdm();feedback('Stage updated.');return true;}
    if(e.type==='change'&&e.target.dataset.userRole){const sel=e.target;MockAPI.updateUser(sel.dataset.userRole,{role:sel.value}).then(res=>{if(res&&res.ok===false){paint();feedback(res.error);}else feedback('Role updated.');});return true;}
    return false;}
  async function admSubmit(f){if(f.id==='admCategoryForm'||f.id==='admFieldForm'){const d=Object.fromEntries(new FormData(f)),res=f.id==='admCategoryForm'?await MockAPI.createCategory(d):await MockAPI.createField(d);if(!res||res.ok===false){feedback(res&&res.error||'The database is not connected.');paint();return true;}paint();feedback(f.id==='admCategoryForm'?'Category added.':'Field added.');return true;}
    if(f.id==='admTaskForm'){clearTimeout(taskAutoTimer);while(f.dataset.saving==='1')await new Promise(r=>setTimeout(r,100));const d=Object.fromEntries(new FormData(f));if(!String(d.task||'').trim()){feedback('A task needs a description.');f.elements.task.focus();return true;}
      d.leadId=d.leadId||'';
      // Running notes go through their own calls so each keeps its own date and time.
      const noteEdits=Object.keys(d).filter(k=>k.startsWith('note:')).map(k=>[k.slice(5),String(d[k]||'').trim()]),newNote=String(d.newNote||'').trim();
      Object.keys(d).forEach(k=>{if(k.startsWith('note:')||k==='newNote')delete d[k];});
      const pl=taskPayload(f);const res=f.dataset.id&&!pl.fields.length?{ok:true,task:MockAPI.getTasks().find(x=>x.id===f.dataset.id)}:await MockAPI.saveTask(pl);
      if(res&&res.conflict){await taskConflict(f,res);return true;}if(!res||res.ok===false||!res.task){feedback(res&&res.error||'The database is not connected.');return true;}
      const before=(MockAPI.getTasks().find(x=>x.id===res.task.id)||res.task).runningNotes||[];
      for(const [noteId,text] of noteEdits){const n=before.find(x=>x.id===noteId);if(!n||n.text===text)continue;const r=await MockAPI.taskNote(text?'edit':'delete',{id:res.task.id,noteId,text});if(r&&r.ok===false){feedback(r.error);return true;}}
      if(newNote){const r=await MockAPI.taskNote('add',{id:res.task.id,text:newNote});if(r&&r.ok===false){feedback(r.error);return true;}}
      const added=!f.dataset.id;A.taskEdit=null;A.taskCopy=null;
      // Opened from a contact: go back to it after saving.
      if(A.taskFrom){const lead=A.taskFrom;A.taskFrom=null;A.taskLead='';A.tab='leads';C.view='list';C.add=false;crmLoad(lead);paint();root.scrollTo({top:0,behavior:'instant'});}else paintAdm();
      feedback(res.next?`Task done. Next one added: ${res.next.task}, due ${fmtDay(res.next.dueDate)}.`:added?'Task added.':'Task saved.');return true;}
    if(f.id==='licForm'){const d=Object.fromEntries(new FormData(f));const res=await MockAPI.saveAgentIds(d);if(!res||res.ok===false){feedback(res&&res.error||'Not saved.');return true;}A.licEdit=false;paintAdm();feedback('License and IDs saved.');return true;}
    if(f.id!=='admEditForm')return false;const d=new FormData(f),id=/^\d+$/.test(f.dataset.id)?Number(f.dataset.id):f.dataset.id,customValues={};MockAPI.customFields().forEach(field=>{customValues[field.id]=d.get('cf-'+field.id);});
    const price=f.elements.downPayment?.dataset.price,termM=termValue(f,'loanTerm');
    if(d.has('assumable')&&termM&&(Number(termM)<1||Number(termM)>480)){feedback('Balance loan term must be between 1 month and 40 years.');f.elements.loanTermY?.focus();return true;}
    const res=await MockAPI.updateListing(id,{replace:true,assumable:d.has('assumable'),assumableRate:d.get('assumableRate'),loanBalance:d.get('loanBalance'),downPayment:String(downCalc(price,d.get('loanBalance'))),rentalRestrictions:d.get('rentalRestrictions'),nonVaBuyers:d.get('nonVaBuyers')||'Not known',monthlyPayment:d.get('monthlyPayment')||'',loanTermMonths:termM,customValues});
    if(!res||res.ok===false){feedback(res&&res.error||'The database is not connected.');return true;}
    // Rebuild the list so the row shows the loan just saved (live listings were joined before the save).
    A.edit=null;A.draft=null;A.forceAssume=null;A.admList=null;paintAdm();feedback(d.has('assumable')?'Saved. This home now uses the loan you entered.':'Saved. The loan was removed from this home.');return true;}
  function calcAssume(){const f=$('#studioAssumeForm');if(!f)return;const d=Object.fromEntries(new FormData(f));const price=Number(d.price),balance=Number(d.balance),rate=Number(d.rate),years=Number(d.years),market=Number(d.market);
    const monthly=(principal,apr,n)=>{let r=apr/1200,months=n*12;return r?principal*r/(1-Math.pow(1+r,-months)):principal/months;};
    const assumed=monthly(balance,rate,years),compare=monthly(balance,market,years),gap=price-balance;
    for(const key of ['price','balance','rate','years','market']){$(`#a-o-${key}`).textContent=key==='price'||key==='balance'?usd(d[key]):key==='years'?d[key]+' years':d[key]+'%';}
    $('#assumePayment').textContent=usd(Math.round(assumed))+' / mo';$('#assumeMarket').textContent=usd(Math.round(compare))+' / mo';$('#assumeDifference').textContent=usd(Math.round(compare-assumed))+' / mo';$('#assumeGap').textContent=gap>=0?usd(gap):'Existing balance above purchase price';
  }
  function admTop(){const m=$('.adm-main');if(m)m.scrollTop=0;}
  function paint(){refMemo=null;const content=$('#studioContent');if(!content)return;
    {const u=MockAPI.currentUser&&MockAPI.currentUser();if(u&&u.role==='admin'){appHead();if(!PUSH.loaded&&(APP.on||state.route==='account'||(state.route==='admin'&&A.tab==='notify')))setTimeout(pushLoad,0);if(goPending){const g=goPending;goPending='';setTimeout(()=>goLink(g),0);APP.sent=true;}if(APP.on&&!APP.sent&&state.route!=='admin'){APP.sent=true;setTimeout(()=>open('admin'),0);}else if(state.route==='admin')APP.sent=true;}}
    const keep=state.route==='admin'&&!!content.querySelector('.adm-side');
    const navTop=keep?(content.querySelector('.adm-side nav')?.scrollTop||0):0;
    const pageTop=keep?(root?.scrollTop||0):0;
    const mainTop=keep?(content.querySelector('.adm-main')?.scrollTop||0):0;
    let r=state.route;const useFinder=['search','advanced','map','multi-dwellings'].includes(r)||(DataPorts.liveFeed&&['sold','new-listings','open-houses','featured'].includes(r));
    const shellHtml=`<div class="studio-shell">${window.SOSCalc&&SOSCalc.views[r]?SOSCalc.view(r):useFinder?finderView(r):r==='map'?mapView():r==='property-detail'?propertyDetail():r==='valuation'?valuation():r==='about-agent'?aboutAgent():r==='assumable'?assumableView():r==='assumable-loans'?assumableLoansView()+nlBox('Assumable page'):r==='assumable-deal'?assumableDealView():r==='price-changes'?priceChangesView():r==='rentals'?rentalsView()+nlBox('Turnkey rentals page'):r==='new-construction'?newConstructionView():r==='new-home-search'?newHomeSearchView():r==='help'?helpView():r==='account'?accountView():r==='admin'?adminView():r==='contact'?leadForm():guidePages[r]?guideView(r):r==='calculator'?calcView():r==='alerts'?alertsView():r==='organizer'?organizerView():r==='blog'?blogView():r==='article'?articleView():searchView(r)}</div>`;
    const barStale=!!state.barStale;state.barStale=false;
    const keepMap=useFinder&&!barStale&&lmap&&$('#hfMap')&&mapShowsAll()&&state.pins&&state.pins.key===pinKey()&&state.pins.done;
    if(!(keepMap&&swapFinderResults(shellHtml)))content.innerHTML=shellHtml;
    prefillVisitorForms();
    viewer?.dispose();viewer=null;root?.classList.toggle('is-admin',r==='admin');

    if(r==='calculator')calc();if(r==='assumable')calcAssume();if(r==='property-detail')calcPd();
    const sort=$('#studioSort');if(sort)sort.addEventListener('change',()=>{state.sort=sort.value;state.page=1;paint();});
    if(keep){const nav=$('.adm-side nav');if(nav)nav.scrollTop=navTop;if(root)root.scrollTop=pageTop;const main=$('.adm-main');if(main)main.scrollTop=mainTop;}
    else content.scrollIntoView({block:'start',behavior:'instant'});
    reveal();if($('#hfMap')&&(!lmap||lmap.getContainer()!==$('#hfMap')))initMap();
    if(DataPorts.liveFeed&&PAGED_ROUTES.includes(r)){ensureMarket();ensurePins();}
    if(DataPorts.liveFeed&&r==='community-detail')ensureCity();
    if(DataPorts.liveFeed&&r==='admin'&&A.tab==='listings')ensureAdminList();
  }
  function shell(){root=document.createElement('div');root.id='studioOverlay';root.className='studio-overlay';root.setAttribute('role','main');root.setAttribute('aria-label','Janardhan Vangala real estate');root.innerHTML=`<div class="studio-wrap"><div id="studioContent" class="studio-content" tabindex="-1"></div><div class="studio-site-footer"><section class="studio-cta-band"><div><span class="studio-eyebrow">READY WHEN YOU ARE</span><h2>Let’s talk about your <em>next move.</em></h2><p>Tell Janardhan what you have in mind, and he will map out the next steps.</p></div><div class="photo-hero-actions"><a class="gold" href="tel:+17022151838">Call (702) 215-1838 ↗</a><button class="ghost" data-go="contact">Send a message</button><button class="ghost" data-go="valuation">What’s my home worth?</button></div></section></div></div>`;
    const foot=$('.studio-site-footer',root);$$('.footer-directory,.photo-credits,.site-footer').forEach(n=>{const c=n.cloneNode(true);c.removeAttribute('id');$$('[id]',c).forEach(x=>x.removeAttribute('id'));foot.appendChild(c);});const yr=$('.footer-bottom span span',foot);if(yr)yr.textContent=new Date().getFullYear();
    document.body.appendChild(root);document.body.classList.add('studio-open');trackOverlayWidth(root);root.addEventListener('scroll',e=>$('#siteHeader')?.classList.toggle('studio-scrolled',e.currentTarget.scrollTop>40),{passive:true});
    root.addEventListener('click',handleClick);root.addEventListener('input',admInput);root.addEventListener('change',admInput);root.addEventListener('submit',handleSubmit);root.addEventListener('input',e=>{if(e.target.closest('#studioCalcForm'))calc();if(e.target.closest('#studioAssumeForm'))calcAssume();if(e.target.closest('#studioPdCalc'))calcPd();});root.addEventListener('change',e=>{if(e.target.closest('#studioPdCalc'))calcPd();if(e.target.matches('.hf-auto'))e.target.form?.requestSubmit();});root.addEventListener('click',e=>{$$('.hf-pop[open]',root).forEach(d=>{if(!d.contains(e.target))d.open=false;});},true);root.addEventListener('mouseover',e=>{const c=e.target.closest('.hf-card');if(c&&!c.classList.contains('is-hot'))hot(c.dataset.hf,false);});
  }
  function open(route='search',params={},rememberHistory=true){let redirected=false;if(route==='communities'){route='search';params={};redirected=true;}if(route==='community-detail'){const city=params&&(params.city||params.area);route='search';params=city?{city}:{};redirected=true;}if(!routes[route])route='search';if(!root){returnFocus=document.activeElement;shell();}{/* Home filters (beds, type...) do not carry over to multiple dwellings, or back. */const kind=route==='multi-dwellings'?'multi':BUY_ROUTES.includes(route)||route==='featured'?'homes':'';if(kind&&kind!==(state.filterKind||'homes')){state.filters={};state.filterKind=kind;}}state.route=route;state.params=params||{};if(route!=='property-detail')state.page=Number(params?.page)||1;if(route==='search'&&params&&(params.city!==undefined||params.maxPrice!==undefined))state.filters={...state.filters,city:params.city||'',maxPrice:params.maxPrice||''};if(params?.filters)state.filters={...params.filters};if(params?.q)state.filters={...parseQuery(params.q),...(params.city?{city:params.city}:{}),...(params.maxPrice?{maxPrice:params.maxPrice}:{}),q:params.q};MockAPI.track('view',{route,...(params?.id?{id:Number(params.id)}:{})});paint();markCurrent(route);root.scrollTo({top:0,behavior:'instant'});$('#siteHeader')?.classList.remove('studio-scrolled');$('#studioContent')?.focus({preventScroll:true});const studioHash=`#studio/${encodeURIComponent(route)}${params.city?'/'+encodeURIComponent(params.city):params.id?'/'+params.id:params.article!==undefined?'/'+params.article:''}`;if(rememberHistory)history.pushState({studio:route,params},'',studioHash);else if(redirected)history.replaceState({studio:route,params},'',studioHash);const thinId=route==='property-detail'?params.id:null,thin=thinId!=null?findHome(thinId):null;if(thin&&thin.listingKey&&!(thin.photos&&thin.photos.length)&&DataPorts.liveFeed){fetch('/api/listings?key='+encodeURIComponent(thin.listingKey)).then(r=>r.json()).then(data=>{if(data&&data.live)DataPorts.homesFrom(data.properties,data.media,data.openHouses);if(state.route==='property-detail'&&String(state.params.id)===String(thinId))paint();}).catch(()=>{});}$$('.nav-dropdown').forEach(n=>n.classList.remove('is-open'));const nd=document.activeElement?.closest?.('#siteHeader .nav-dropdown');if(nd){nd.classList.add('nav-hush');document.activeElement.blur();nd.addEventListener('mouseleave',()=>nd.classList.remove('nav-hush'),{once:true});}$('#mobileMenu')?.classList.remove('is-open');document.body.classList.remove('menu-open');$('#menuToggle')?.setAttribute('aria-expanded','false');}
  function close(updateHistory=true){if(!root)return;lmap?.remove();lmap=null;markers={};pinLayer=null;pinCanvas=null;viewer?.dispose();viewer=null;root.remove();root=null;document.body.classList.remove('studio-open');markCurrent(null);$('#siteHeader')?.classList.remove('studio-scrolled');returnFocus?.focus?.({preventScroll:true});if(updateHistory&&location.hash.startsWith('#studio/')){try{history.replaceState({},'',location.pathname+location.search+'#home')}catch(e){location.hash='home'}}}
  function refreshBadge(){const badge=$('#savedBadge'),n=fav().length;if(badge){badge.textContent=n;badge.hidden=!n;}}
  const feedback=message=>{let toast=$('#toast');if(toast){toast.textContent=message;toast.classList.add('visible');setTimeout(()=>toast.classList.remove('visible'),3200);}};
  async function handleClick(e){const t=e.target.closest('[data-studio],[data-go],[data-community],[data-property],[data-fave],[data-action],[data-region],[data-article],[data-jump],[data-page],[data-cd-page],[data-adm-page]');if(!t)return;const action=t.dataset.action;
    if(t.dataset.jump){const target=root.querySelector('#'+t.dataset.jump);if(target){const y=target.getBoundingClientRect().top+root.scrollTop-90;root.scrollTo({top:y,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}return;}
    if(t.dataset.page){if(t.disabled)return;state.page=Math.max(1,Number(t.dataset.page)||1);state.market=null;paint();(root.querySelector('.hf-results-head')||root.querySelector('.studio-listing-toolbar'))?.scrollIntoView({block:'start'});return;}
    if(t.dataset.cdPage){if(t.disabled)return;state.cdPage=Math.max(1,Number(t.dataset.cdPage)||1);state.cityMarket=null;paint();$('#cd-homes',root)?.scrollIntoView({block:'start'});return;}
    if(t.dataset.admPage){if(t.disabled)return;A.listPage=Math.max(1,Number(t.dataset.admPage)||1);A.admList=null;paintAdm();return;}
    if(action==='market-retry'){state.market=null;paint();return;}
    if(t.dataset.studio){let filters=null;try{filters=t.dataset.filters?JSON.parse(t.dataset.filters):null;}catch{}open(t.dataset.studio,filters?{filters}:t.dataset.area?{city:t.dataset.area}:{});return;}
    if(t.dataset.go){open(t.dataset.go);return;}
    if(t.dataset.community){state.cdAssumable=false;state.cdPage=1;state.cityMarket=null;open('community-detail',{city:t.dataset.community});return;}
    if(t.dataset.property){const v=t.dataset.property;open('property-detail',{id:/^\d+$/.test(v)?Number(v):v});if(t.dataset.cmp)setTimeout(()=>root&&root.querySelector('.cmp-box')?.scrollIntoView({block:'start'}),80);return;}
    if(t.dataset.article!==undefined){open('article',{article:Number(t.dataset.article)});return;}
    if(t.dataset.region!==undefined){state.region=t.dataset.region;paint();return;}
    if(t.dataset.fave){MockAPI.toggleFavorite(Number(t.dataset.fave));MockAPI.track('favorite',{id:Number(t.dataset.fave)});refreshBadge();paint();const now=fav().includes(Number(t.dataset.fave));
      // QA issue CHR-15 (Dec 28, 2026): say where a signed-out save lives, and that signing in keeps it on every device.
      feedback(DataPorts.mode!=='database'?'The database is not connected.':!now?'Removed from saved homes.':MockAPI.currentUser()?'Saved to your account.':'Saved on this browser. Sign in or create a free account to keep it on all your devices — your saves move to your account.');return;}
    if(action==='close'){close();return;}
    if(action.startsWith('mp-')&&await mpDo(action,t))return;
    if(action==='map-area-clear'){state.mapArea=null;state.mapView=null;state.page=1;if(lmap)lmap._userMoved=false;pinsFitted=null;await ensureMarket();if(lmap)drawPins();return;}
    if(await admAction(action,t))return;
    if(action==='phone-resend'){if(A.phoneSent)phoneSend(A.phoneSent.phone,null).then(ok=>{if(ok)feedback('A new code is on its way.');});return;}if(action==='phone-change'){A.phoneSent=null;paint();setTimeout(()=>$('#phoneStartForm [name=phone]')?.focus(),0);return;}if(action==='phone-confirm-current'){const u=MockAPI.currentUser();if(u&&u.phone)phoneSend(u.phone,null);return;}if(action==='phone-remove'){if(!confirm('Remove your phone number?'))return;MockAPI.removePhone().then(res=>{paint();feedback(res&&res.ok?'Phone number removed.':(res&&res.error)||'Could not remove it.');});return;}if(action==='acct-settings'){A.acctOpen=!A.acctOpen;paint();if(A.acctOpen)setTimeout(()=>$('.acct-set')?.scrollIntoView({block:'start',behavior:'smooth'}),0);return;}if(action==='sign-out'){A.acctOpen=false;MockAPI.signOut();refreshAuth();state.accountMode='in';open('account');feedback('You are signed out.');return;}
    if(action==='demo-login'){state.accountMode='in';paint();const f=$('#studioAuthForm');f.elements.email.value=t.dataset.email;f.elements.password.value=t.dataset.pw;f.querySelector('.auth-submit').focus();return;}
    if(action==='toggle-pw'){const i=t.previousElementSibling,show=i.type==='password';i.type=show?'text':'password';t.classList.toggle('on',show);t.setAttribute('aria-label',show?'Hide password':'Show password');return;}
    if(action==='clear-filters'){state.filters={};paint();return;}
    if(action==='clear-pop'){t.dataset.keys.split(',').forEach(k=>delete state.filters[k]);paint();return;}
    if(action==='only-assumable'){state.filters={...state.filters,assumableOnly:true};paint();return;}
    if(action==='show-all-homes'){delete state.filters.assumableOnly;delete state.filters.loanType;paint();return;}
    if(action==='cd-homes'){state.cdAssumable=t.dataset.mode==='assumable';paint();const el=$('#cd-homes',root);if(el)root.scrollTo({top:el.getBoundingClientRect().top+root.scrollTop-110,behavior:'instant'});return;}
    if(action==='community-assumable'){state.cdAssumable=true;open('community-detail',{city:t.dataset.city});const el=$('#cd-homes',root);if(el)root.scrollTo({top:el.getBoundingClientRect().top+root.scrollTop-110,behavior:'instant'});return;}
    if(action==='fit-map'){lmap?.closePopup();fitMap();return;}
    if(action==='share-home'){const h=findHome(t.dataset.id),url=location.href.split('#')[0]+'#studio/property-detail/'+t.dataset.id;try{if(navigator.share){await navigator.share({title:h?.name||document.title,url});}else{await navigator.clipboard.writeText(url);feedback('Listing link copied to your clipboard.');}}catch(err){if(err?.name!=='AbortError')feedback('Copy this link: '+url);}return;}
    // QA issue CHR-22 (Dec 28, 2026): saving a search doesn't email anyone by itself, so offer an alert for it, said plainly.
    if(action==='save-search'){const res=await MockAPI.saveSearch(state.filters);if(res&&res.ok===false){feedback(res.error);return;}
      const u=MockAPI.currentUser(),f=state.filters||{};
      if(u&&u.email&&confirm('Search saved. Also email you new homes that match it (daily)? You can pause or delete the alert any time in Saved homes & searches.')){await MockAPI.subscribeAlerts({email:u.email,city:f.city||'',type:f.type||'',minPrice:f.minPrice||'',maxPrice:f.maxPrice||'',minBeds:f.minBeds||'',minBaths:f.minBaths||'',frequency:'Daily'});feedback('Search saved, and a daily email alert is on.');}
      else feedback(u?'Search saved. No email alert was created.':'Search saved on this browser. Sign in to get email alerts for it.');return;}
    if(action==='delete-search'){MockAPI.removeSavedSearch(t.dataset.id);paint();return;}
    if(action==='apply-saved'){const saved=MockAPI.getSavedSearches().find(x=>String(x.id)===String(t.dataset.id));if(saved){const {id,createdAt,...rest}=saved;state.filters=rest;open('advanced');}return;}
    if(action==='toggle-alert'){MockAPI.toggleAlert(t.dataset.id);paint();return;}
    if(action==='remove-alert'){if(!confirm('Delete this alert? You will stop getting its emails.'))return;MockAPI.removeAlert(t.dataset.id);paint();return;}
    if(action==='filter-community'){if(state.cdAssumable){open('assumable-loans');return;}state.filters={city:t.dataset.city};open('search');return;}
    if(action==='inquiry'){const h=MockAPI.listings.find(x=>x.id===Number(t.dataset.id));open('contact');const f=$('#studioLeadForm');if(f&&h){f.elements.intent.value='tour';f.elements.message.value=`I would like to learn about homes similar to ${h.name} in ${h.city}.`;}return;}
    if(action.startsWith('inv-')&&await invDo(action,t))return;
    if(action==='tr-sort'){const k=t.dataset.key;state.trDir=state.trSort===k?-(state.trDir||-1):(k==='price'||k==='grm'||k==='leaseEnd'?1:-1);state.trSort=k;paint();return;}
    if(action==='demo-purge'){if(A.demo&&A.demo.busy)return;A.demo={busy:true};paint();
      const label={assumable_data:'loans',custom_values:'loan details',assumable_review:'review rows',rental_listings:'turnkey rentals'};
      const list=c=>Object.entries(c||{}).filter(([,n])=>n).map(([k,n])=>`${n} ${label[k]}`).join(', ');
      MockAPI.mutateRaw('demo.purge',{dryRun:true}).then(async r=>{
        if(!r||r.ok===false){A.demo={result:(r&&r.error)||'Could not check for demo records.'};paint();return;}
        if(!r.total){A.demo={result:'No demo records left.'};paint();return;}
        if(!confirm(`Delete ${list(r.counts)}? This cannot be undone.`)){A.demo={result:`Found ${list(r.counts)}. Nothing was deleted.`};paint();return;}
        const x=await MockAPI.mutateRaw('demo.purge',{});A.demo={result:x&&x.ok?`Deleted ${list(x.counts)}.`:(x&&x.error)||'Could not delete.'};await MockAPI.refresh?.();paint();});return;}
    if(action==='tr-city'){state.trCity=t.dataset.city||'';paint();return;}if(action==='tr-waiting'){state.trWaiting=!state.trWaiting;paint();return;}
    if(action==='pcp-more'){state.pcpN=(state.pcpN||50)+50;paint();return;}
    if(action==='pcp-reload'){state.pcPub=null;paint();return;}
    if(action==='as-deal'){open('assumable-deal',{id:t.dataset.id});return;}
    if(action==='as-pdf'){cmpDownload(t.dataset.id);return;}
    if(action==='as-preview'){state.asPreview=!state.asPreview;paint();return;}
    if(action==='as-view'){state.asView=t.dataset.view;paint();return;}
    if(action==='as-sort'){const k=t.dataset.key;state.asDir=state.asSort===k?-(state.asDir||1):1;state.asSort=k;paint();return;}
    if(action==='as-verified'){state.asVerified=!state.asVerified;paint();return;}
    if(action==='as-program'){state.asProgram=t.dataset.program||'';paint();return;}
    if(action==='assumable-report'){open('assumable-loans');return;}
    if(action==='account-mode'){const em=$('#studioAuthForm [name=email]')?.value?.trim();if(em)state.authEmail=em;state.accountMode=t.dataset.mode;state.authMsg='';paint();return;}
    if(action.startsWith('tf-')&&await tfDo(action,t))return;
    if(action==='twofa-backup'){const f=$('#studioTwofaForm');state.authStep={...state.authStep,backup:!state.authStep.backup,trust:f?.elements.trust.checked};paint();$('#studioTwofaForm [name=code]')?.focus();return;}
    if(action==='twofa-resend'){t.disabled=true;const res=await MockAPI.twofaResend(state.authStep.ticket);t.disabled=false;if(res.expired){state.authStep=null;state.authMsg=res.error;paint();return;}feedback(res.ok?`New code sent to ${res.sentTo}.`:res.error);return;}
    if(action==='auth-back'){state.authStep=null;state.accountMode='in';paint();(state.authEmail?$('#studioAuthForm [name=password]'):$('#studioAuthForm [name=email]'))?.focus();return;}
    if(action==='auth-go-signin'){state.authStep=null;state.accountMode='in';if(t.dataset.email)state.authEmail=t.dataset.email;state.authMsg='You already have an account with this email. Sign in below, or tap “Forgot password?” if you do not remember your password.';paint();root?.scrollTo({top:0});$('#studioAuthForm [name=password]')?.focus({preventScroll:true});return;}
    if(action==='auth-go-signup'){state.authStep=null;state.accountMode='up';if(t.dataset.email)state.authEmail=t.dataset.email;state.authMsg='';paint();root?.scrollTo({top:0});$('#studioAuthForm [name=name]')?.focus({preventScroll:true});return;}
    if(action==='auth-forgot'){const pre=($('#studioAuthForm [name=email]')?.value||state.authStep?.email||state.authEmail||'').trim();if(pre)state.authEmail=pre;state.authStep={kind:'forgot',email:pre};state.authMsg='';paint();$('#studioForgotForm [name=email]')?.focus();return;}
    if(action==='auth-reset-resend'){const st=state.authStep;if(!st||!st.email)return;t.disabled=true;const res=await MockAPI.forgotPassword(st.email);t.disabled=false;const err=$('#authResetErr');if(err){err.hidden=!!res.ok;err.textContent=res.ok?'':res.error;}feedback(res.ok?'A new reset code is on its way to '+res.sentTo+'.':res.error);return;}
    if(action==='auth-resend'){const st=state.authStep;if(!st)return;t.disabled=true;const res=await MockAPI.resendCode(st.ticket);t.disabled=false;if(res.ok&&res.ticket)st.ticket=res.ticket;if(res.expired){state.authStep=null;paint();}const err=$('#authCodeErr');if(err){err.hidden=!!res.ok;err.textContent=res.ok?'':res.error;}feedback(res.ok?'A new code is on its way to '+res.sentTo+'.':res.error);return;}
    if(action==='phone-later'){try{sessionStorage.setItem('sosPhoneLater','1');}catch{}A.phoneSent=null;$('.acct-phone')?.remove();return;}
    if(action==='pd-mode'){const f=$('#studioTourForm');if(!f)return;f.dataset.mode=t.dataset.mode;$$('.pd-mode button',f).forEach(b=>b.classList.toggle('active',b.dataset.mode===t.dataset.mode));if(!t.closest('#studioTourForm')){f.scrollIntoView({block:'center',behavior:'smooth'});f.elements.name?.focus({preventScroll:true});}return;}
    if(action==='gallery'||action==='gallery-go'){const g=$('.pd-gallery'),thumbs=$$('.pd-thumbs button',g),n=thumbs.length;let i=action==='gallery'?(Number(g.dataset.index)+Number(t.dataset.step)+n)%n:Number(t.dataset.index);g.dataset.index=i;const img=$('#pdMainPhoto');img.classList.remove('swap');void img.offsetWidth;img.src=$('img',thumbs[i]).src;img.alt=`Photo ${i+1} of ${n}`;img.classList.add('swap');$('#pdCount').textContent=`${i+1} / ${n}`;thumbs.forEach((b,j)=>b.classList.toggle('active',j===i));return;}
    if(action==='sh-from-home'){const h=findHome(t.dataset.id);if(h)shPickOpen(h);return;}
    if(action==='bh-note'){state.bhOpen=t.dataset.id;paint();setTimeout(()=>$(`.bh-note[data-id="${CSS.escape(t.dataset.id)}"] textarea`)?.focus(),0);return;}
    if(action==='bh-react'){const h=MockAPI.getShowings().find(x=>x.id===t.dataset.id);if(!h)return;const r=h.buyerReaction===t.dataset.r?'':t.dataset.r;t.disabled=true;
      const res=await MockAPI.reactShowing(h.id,r,r==='Pass'?h.buyerReason:'',h.buyerComment);if(res&&res.ok===false){feedback(res.error||'Not sent.');t.disabled=false;return;}
      if(r==='Pass')state.bhOpen=h.id;feedback(r?{Love:'Thanks! Janardhan will know you love it.',Watch:'Added to your watch list.',Tour:'Showing requested. Janardhan will reach out to set a time.',Pass:'Got it. Tell Janardhan why, if you like.'}[r]:'Answer cleared.');paint();return;}
    if(action==='share'){const url=location.href,title=$('.studio-property-intro h1')?.textContent||document.title;try{if(navigator.share){await navigator.share({title,url});}else{await navigator.clipboard.writeText(url);feedback('Listing link copied to your clipboard.');}}catch(err){if(err?.name!=='AbortError')feedback('Copy this link: '+url);}return;}
    if(action==='virtual-tour'){const m=$('#pdTour');if(m){m.hidden=false;m.querySelector('[data-action=close-tour]')?.focus();}return;}
    if(action==='close-tour'){const m=$('#pdTour');if(m)m.hidden=true;$('[data-action=virtual-tour]')?.focus();return;}
    if(action==='zoom-in'||action==='zoom-out'){state.mapZoom=Math.max(.8,Math.min(1.7,state.mapZoom+(action==='zoom-in'?.17:-.17)));const m=$('#mapWorld');if(m)m.style.transform=`scale(${state.mapZoom})`;return;}
  }
  async function handleSubmit(e){const f=e.target;if(f.matches&&f.matches('.pager-jump')){e.preventDefault();const max=Number(f.dataset.max)||1,inp=f.elements.pg,v=Math.round(Number(inp.value));
      if(!v||v<1||v>max){inp.setAttribute('aria-invalid','true');inp.select();feedback(`Enter a page from 1 to ${max.toLocaleString()}.`);return;}
      const b=document.createElement('button');b.setAttribute('data-'+f.dataset.pagerAttr,String(v));handleClick({target:b,preventDefault(){},stopPropagation(){}});return;}
if(f.id==='shForm'){e.preventDefault();await shSubmit(f);return;}if(f.classList&&f.classList.contains('bh-note')){e.preventDefault();const h=MockAPI.getShowings().find(x=>x.id===f.dataset.id);if(!h)return;const d=Object.fromEntries(new FormData(f));const res=await MockAPI.reactShowing(h.id,h.buyerReaction||'',d.reason||h.buyerReason||'',d.comment||'');if(res&&res.ok===false){feedback(res.error||'Not sent.');return;}state.bhOpen=null;feedback('Sent to Janardhan.');paint();return;}if(['brOfferForm','brPasteForm','brSourceForm'].includes(f.id)){e.preventDefault();await brSubmit(f);return;}if(['qmHomeForm','qmPasteForm','qmSourceForm'].includes(f.id)){e.preventDefault();await qmSubmit(f);return;}if(f.id==='qmFilters'){e.preventDefault();return;}if(f.id==='brFilters'){e.preventDefault();return;}if(f.id==='admRateForm'){e.preventDefault();await rtSubmit(f);return;}if(f.id==='admRefiSettings'){e.preventDefault();await rsSubmit(f);return;}if(f.id==='admLostForm'){e.preventDefault();await lsSubmit(f);return;}if(['admRefiFilters','admLostFilters','admRateHist'].includes(f.id)){e.preventDefault();return;}if(f.id==='invAgreeForm'){e.preventDefault();await invSubmit(f);return;}if(f.id==='admClosedForm'){e.preventDefault();await chSubmit(f);return;}if(f.id==='admPartnerForm'){e.preventDefault();await rpSubmit(f);return;}if(f.id==='admVendorForm'){e.preventDefault();await vdSubmit(f);return;}if(f.id==='admPartnerFilters'){e.preventDefault();return;}if(f.id==='admClosedFilters'){e.preventDefault();return;}if(f.id==='admRentalForm'){e.preventDefault();await trSubmit(f);return;}if(f.id==='admRentalFilters'){e.preventDefault();return;}if(f.id==='admLoanPayForm'){e.preventDefault();await lpSubmit(f);return;}if(f.id==='admLoanPayFilters'){e.preventDefault();return;}if(f.id==='admPayForm'){e.preventDefault();await cpSubmit(f);return;}if(f.id==='admPayFilters'){e.preventDefault();return;}if(f.id==='clWipeForm'){e.preventDefault();await clWipeSubmit(f);return;}if(f.id==='rvVerifyForm'){e.preventDefault();await rvVerifySubmit(f);return;}if(f.classList.contains('dd-form')){e.preventDefault();await ddSubmit(f);return;}if(f.id==='admLoanForm'){e.preventDefault();await clSubmit(f);return;}if(f.id==='admLoanFilters'){e.preventDefault();return;}if(f.id==='admDealForm'){e.preventDefault();await dealSubmit(f);return;}if(f.id==='ncFilters'){e.preventDefault();return;}if(['crmAddForm','crmNoteForm','crmDetailsForm','crmProfileForm','crmTaskForm','crmWipeForm','crmRelForm'].includes(f.id)){e.preventDefault();await crmSubmit(f);return;}if(f.id==='admLeadFilters'){e.preventDefault();return;}if(f.matches('[data-flag-form]')){e.preventDefault();await saveFlagForm(f);return;}if(f.id==='admReviewFilters'||f.id==='admCfgFilters'){e.preventDefault();return;}if(f.classList.contains('tk-note-add')){e.preventDefault();await taskNoteAdd(f);return;}if(f.id==='admEditForm'||f.id==='admCategoryForm'||f.id==='admFieldForm'||f.id==='admTaskForm'||f.id==='licForm'){e.preventDefault();if(f.id==='admEditForm'&&document.activeElement?.name==='newFieldName'){await admAction('adm-add-field',f.querySelector('[data-action=adm-add-field]'));return;}await admSubmit(f);return;}
    if(f.id==='studioForgotForm'){e.preventDefault();const err=$('.auth-error',f),emailInp=f.elements.email,email=String(emailInp.value||'').trim();if(!emailInp.checkValidity()||!email){err.hidden=false;err.textContent='Enter a valid email address.';emailInp.focus();return;}
      state.authEmail=email;const btn=$('.auth-submit',f);btn.disabled=true;let res;try{res=await MockAPI.forgotPassword(email);}finally{btn.disabled=false;}
      if(!res.ok){err.hidden=false;if(res.code==='NO_ACCOUNT')err.innerHTML=authErrWithAction(res.error,'auth-go-signup',email,'Create an account →');else err.textContent=res.error;return;}
      state.authStep={kind:'reset',email,sentTo:res.sentTo,minutes:res.minutes};state.authMsg='';paint();$('#studioResetForm [name=code]')?.focus();feedback(res.message||'Reset code sent.');return;}
    if(f.id==='studioResetForm'){e.preventDefault();const err=$('.auth-error',f),code=f.elements.code.value.replace(/\D/g,''),pw=f.elements.password.value,confirm=f.elements.confirm.value;
      if(code.length!==6){err.hidden=false;err.textContent='Enter the 6-digit code from the email.';f.elements.code.focus();return;}
      if(pw.length<8){err.hidden=false;err.textContent='Use a password with at least 8 characters.';f.elements.password.focus();return;}
      if(pw!==confirm){err.hidden=false;err.textContent='Passwords do not match. Check both fields and try again.';f.elements.confirm.focus();return;}
      const btn=$('.auth-submit',f),email=state.authStep.email;btn.disabled=true;let res;try{res=await MockAPI.resetPassword({email,code,password:pw});}finally{btn.disabled=false;}
      if(!res.ok){err.hidden=false;err.textContent=res.error;if(res.expired)f.elements.code.select();return;}
      state.authStep=null;state.accountMode='in';state.authEmail=email;state.authMsg=res.message||'Your password has been reset. Sign in with your new password.';paint();$('#studioAuthForm [name=password]')?.focus();feedback('Password reset. Sign in with your new password.');return;}
    if(f.id==='studioCodeForm'){e.preventDefault();const err=$('.auth-error',f),code=f.elements.code.value.replace(/\D/g,'');if(code.length!==6){err.hidden=false;err.textContent='Enter the 6-digit code from the email.';f.elements.code.focus();return;}
      const btn=$('.auth-submit',f);btn.disabled=true;let res;try{res=await MockAPI.verifyCode(state.authStep.ticket,code);}finally{btn.disabled=false;}
      if(!res.ok){if(res.expired){state.authStep=null;paint();feedback(res.error);return;}err.hidden=false;err.textContent=res.error;f.elements.code.select();return;}
      state.authStep=null;state.authEmail='';refreshAuth();feedback(res.verified||res.created?`Welcome, ${res.user.name.split(' ')[0]}. Your email is verified and your account is ready.`:`Signed in as ${res.user.name}.`);{const next=state.afterAuth;state.afterAuth=null;open(res.user.role==='admin'?'admin':(next||'account'));}return;}
    if(f.id==='cfgTestMail'){e.preventDefault();const err=$('.auth-error',f),d=Object.fromEntries(new FormData(f)),btn=$('button[type=submit]',f);
      const payload={kind:d.kind,to:String(d.to||'').trim(),mls:String(d.mls||'').trim(),bcc:!!f.elements.bcc?.checked};A.testMail={...A.testMail,...payload};
      btn.disabled=true;const old=btn.textContent;btn.textContent='Sending…';let res;try{res=await MockAPI.sendTestEmail(payload);}finally{btn.disabled=false;btn.textContent=old;}
      if(!res||res.ok===false){err.hidden=false;err.textContent=res&&res.error||'The test email was not sent.';return;}err.hidden=true;
      feedback(`Test email sent to ${res.to}${res.bcc&&res.bcc.length?' (BCC: '+res.bcc.join(', ')+')':''}. Check your inbox.`);return;}
    if(f.id==='tfConfirmForm'||f.id==='tfCheckForm'){e.preventDefault();await tfSubmit(f);return;}
    if(f.id==='acctProfileForm'||f.id==='acctPasswordForm'){e.preventDefault();await acctSubmit(f);return;}
    if(f.id==='mpGrantForm'){e.preventDefault();await mpGrantSubmit(f);return;}
    if(f.id==='phoneStartForm'||f.id==='phoneCodeForm'){e.preventDefault();await phoneSubmit(f);return;}
    if(f.id==='studioTwofaForm'){e.preventDefault();const st=state.authStep,err=$('.auth-error',f),btn=$('.auth-submit',f),code=f.elements.code.value.trim();
      if(!code){err.hidden=false;err.textContent=st.backup?'Enter a backup code.':'Enter the 6-digit code.';return;}
      btn.disabled=true;let res;try{res=await MockAPI.twofaVerify(st.ticket,code,!!st.backup,f.elements.trust.checked);}finally{btn.disabled=false;}
      if(!res.ok){if(res.expired){state.authStep=null;state.accountMode='in';state.authMsg=res.error;paint();return;}err.hidden=false;err.textContent=res.error+(res.triesLeft!=null&&res.triesLeft<3?` (${res.triesLeft} tr${res.triesLeft===1?'y':'ies'} left)`:'');f.elements.code.select();return;}
      state.authStep=null;state.authEmail='';refreshAuth();feedback(`Signed in as ${res.user.name}.`+(res.backupLeft!=null?` You have ${res.backupLeft} backup code${res.backupLeft===1?'':'s'} left.`:''));{const next=state.afterAuth;state.afterAuth=null;open(res.user.role==='admin'?'admin':(next||'account'));}return;}
    if(f.id==='studioAuthForm'){e.preventDefault();const err=$('.auth-error',f),bad=[...f.elements].find(x=>x.willValidate&&!x.checkValidity());if(bad){err.hidden=false;err.textContent=bad.name==='email'?'Enter a valid email address.':bad.name==='password'?(f.dataset.mode==='up'?'Use a password with at least 8 characters.':'Enter your password.'):bad.name==='password2'?'Type your password again to confirm it.':bad.name==='terms'?'Please agree to the Terms of use and Privacy policy.':'Enter your name.';bad.focus();return;}
      if(f.dataset.mode==='up'&&f.elements.password2&&f.elements.password.value!==f.elements.password2.value){err.hidden=false;err.textContent='The two passwords don\u2019t match.';f.elements.password2.focus();return;}
      err.hidden=true;err.textContent='';
      const d=Object.fromEntries(new FormData(f)),btn=$('.auth-submit',f);if(d.email)state.authEmail=String(d.email).trim();btn.disabled=true;let res;try{res=f.dataset.mode==='up'?await MockAPI.signUp(d):await MockAPI.signIn(d.email,d.password);}finally{btn.disabled=false;}
      if(res.twofa&&res.ticket){state.authStep={kind:'twofa',ticket:res.ticket,method:res.method,sentTo:res.sentTo,note:res.sendError||''};state.authMsg='';paint();$('#studioTwofaForm [name=code]')?.focus();return;}
      if(res.needCode&&res.ticket){state.authStep={ticket:res.ticket,sentTo:res.sentTo,minutes:res.minutes,mode:res.needsVerification?'verify':f.dataset.mode,note:res.ok?'':res.error};state.authMsg='';paint();$('#studioCodeForm [name=code]')?.focus();return;}
      if(!res.ok){err.hidden=false;const em=String(d.email||'').trim();if(res.code==='ACCOUNT_EXISTS')err.innerHTML=authErrWithAction(res.error,'auth-go-signin',em,'Sign in →');else if(res.code==='INVALID_CREDENTIALS')err.innerHTML=authErrWithAction(res.error,'auth-go-signup',em,'Create an account →');else err.textContent=res.error;return;}
      state.authEmail='';refreshAuth();feedback(f.dataset.mode==='up'?`Welcome, ${res.user.name.split(' ')[0]}. Your account is ready.`:`Signed in as ${res.user.name}.`);{const next=state.afterAuth;state.afterAuth=null;open(res.user.role==='admin'?'admin':(next||'account'));};return;}if(f.id==='studioSearchForm'){e.preventDefault();const d=new FormData(f),res=Object.fromEntries(d);let next={...res,features:d.getAll('features'),openOnly:d.has('openOnly'),newOnly:d.has('newOnly'),featuredOnly:d.has('featuredOnly'),assumableOnly:d.has('assumableOnly'),tourOnly:d.has('tourOnly')};
      const q=String(res.q||'').trim();if(q&&q!==state.filters.q){const p=parseQuery(q);next={...next,...p,features:[...new Set([...next.features,...(p.features||[])])]};}
      Object.keys(next).forEach(k=>{if(next[k]===''||next[k]===false||(Array.isArray(next[k])&&!next[k].length))delete next[k];});state.filters=next;state.page=1;MockAPI.track('search');paint();root.querySelector('.studio-listing-toolbar')?.scrollIntoView({block:'start',behavior:'smooth'});return;}
    if(f.id==='studioSaveSearchForm'){e.preventDefault();if(!f.reportValidity())return;const res=await MockAPI.saveSearch({...state.filters,email:f.elements.email.value.trim()});f.reset();feedback(res&&res.ok===false?res.error:'Search saved.');return;}
    if(f.id==='studioTourForm'){e.preventDefault();if(!f.reportValidity())return;const data=Object.fromEntries(new FormData(f)),h=findHome(f.dataset.id),mode=f.dataset.mode;if(mode!=='tour'){delete data.date;delete data.time;delete data.tourType;}const res=await MockAPI.saveInquiry({...data,intent:mode==='tour'?'tour':'info',listing:h?.reference,home:h?.name,source:'property-detail'});$('.studio-form-status',f).innerHTML=res&&res.success?`<div class="studio-success">${mode==='tour'?`Tour request sent to Janardhan for ${esc(new Date(data.date+'T12:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}))}, ${esc(String(data.time).toLowerCase())}, ${esc(String(data.tourType).toLowerCase())}.`:'Your question was sent to Janardhan.'}${res.confirmed?' We emailed you a confirmation.':''}</div>`:`<div class="studio-error" role="alert">${esc(res?.error||'Your request could not be sent. Please try again, or call (702) 215-1838.')}</div>`;if(res&&res.success){f.reset();prefillVisitorForms();}return;}
    if(f.classList.contains('studioInlineAlert')||f.classList.contains('studioReportForm')){e.preventDefault();if(!f.reportValidity())return;const d=Object.fromEntries(new FormData(f));const report=f.classList.contains('studioReportForm');const res=await MockAPI.subscribeAlerts({...d,city:f.dataset.city,frequency:d.frequency||'Instant',kind:report?'market-report':'listing-alert'});if(res&&res.ok!==false)f.reset();feedback(res&&res.ok===false?res.error:(report?`${f.dataset.city} market report saved.`:`${f.dataset.city} listing alert saved.`));return;}
    if(f.id==='studioLeadForm'){e.preventDefault();if(!f.reportValidity())return;const data=Object.fromEntries(new FormData(f));const btn=f.querySelector('button[type=submit]');if(btn)btn.disabled=true;try{const res=await MockAPI.saveInquiry({...data,source:state.route,intent:data.intent||'valuation',home:data.address||data.home||'—'});$('#studioFormStatus').innerHTML=res&&res.success?`<div class="studio-success">Thank you${data.name?', '+esc(String(data.name).trim().split(/\s+/)[0]):''}! Your message was sent to Janardhan. ${res.confirmed?'We emailed you a confirmation, and he':'He'} will get back to you soon.</div>`:`<div class="studio-error" role="alert">${esc(res?.error||'Your message could not be sent. Please try again, or call (702) 215-1838.')}</div>`;if(res&&res.success){f.reset();prefillVisitorForms();}}finally{if(btn)btn.disabled=false;}return;}
    if(f.id==='studioAlertForm'){e.preventDefault();if(!f.reportValidity())return;const d=Object.fromEntries(new FormData(f));const res=await MockAPI.subscribeAlerts(d);if(res&&res.ok===false){feedback(res.error);return;}paint();feedback('Listing alert saved.');return;}
  }
  function calc(){const f=$('#studioCalcForm');if(!f)return;const d=Object.fromEntries(new FormData(f)),p=Number(d.price),down=Number(d.down),rate=Number(d.rate)/1200,n=Number(d.years)*12,loan=p*(1-down/100),pi=rate?loan*rate/(1-Math.pow(1+rate,-n)):loan/n,tax=p*Number(d.tax)/1200,insurance=Number(d.insurance)/12,total=pi+tax+insurance;
    for(const key of ['price','down','rate','years','tax','insurance']){const out=$('#o-'+key);if(out)out.textContent=key==='price'||key==='insurance'?usd(d[key]):d[key]+(key==='years'?' years':'%');}
    $('#calcTotal').innerHTML=`${usd(Math.round(total))} <small>/ MO</small>`;$('#calcPI').textContent=usd(Math.round(pi));$('#calcTax').textContent=usd(Math.round(tax));$('#calcInsurance').textContent=usd(Math.round(insurance));$('.studio-pie')?.style.setProperty('--share',`${(pi/total)*100}%`);
  }
  document.addEventListener('click',e=>{
    let trigger=e.target.closest('[data-studio]');if(trigger&&!trigger.closest('#studioOverlay')){e.preventDefault();const route=trigger.dataset.article!==undefined?'article':trigger.dataset.studio;let filters=null;try{filters=trigger.dataset.filters?JSON.parse(trigger.dataset.filters):null;}catch{}open(route,filters?{filters}:trigger.dataset.area?{city:trigger.dataset.area}:trigger.dataset.article!==undefined?{article:Number(trigger.dataset.article)}:{});return;}
    if(e.target.closest('[data-favorite]')){setTimeout(refreshBadge,0);}
    const anchor=e.target.closest('a[href^="#"]');if(root&&anchor&&anchor.closest('#studioOverlay .footer-bottom')&&anchor.getAttribute('href')==='#home'){e.preventDefault();root.scrollTo({top:0,behavior:'smooth'});return;}
    if(root&&anchor&&!anchor.closest('.studio-content')){close(false);if(anchor.getAttribute('href')==='#home'){e.preventDefault();history.pushState({},'',location.pathname+location.search+'#home');scrollTo({top:0,behavior:'instant'});}return;}
    const nav=e.target.closest('.nav-trigger');if(nav){nav.parentElement.classList.toggle('is-open');nav.setAttribute('aria-expanded',String(nav.parentElement.classList.contains('is-open')));return;}
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&root){const tour=$('#pdTour');if(tour&&!tour.hidden){tour.hidden=true;$('[data-action=virtual-tour]')?.focus();}}});
  window.addEventListener('popstate',()=>{const match=location.hash.match(/^#studio\/([^/]+)(?:\/(.+))?/);if(match){const route=decodeURIComponent(match[1]),value=match[2]?decodeURIComponent(match[2]):null;open(route,value?route==='community-detail'?{city:value}:route==='article'?{article:Number(value)}:route==='assumable-deal'?{id:value}:{id:Number(value)}:{},false);}else if(root){close(false);}});
  // Remember whether Automation errors is open or collapsed ("toggle" does not bubble, so listen in the capture phase).
  document.addEventListener('toggle',e=>{const d=e.target;if(d&&d.matches&&d.matches('[data-cfg-group]')&&!A.cfgQ){A.cfgClosed=A.cfgClosed||new Set();d.open?A.cfgClosed.delete(d.dataset.cfgGroup):A.cfgClosed.add(d.dataset.cfgGroup);}
    if(d&&d.matches&&d.matches('[data-cfg-audit]'))A.auditOpen=d.open;
    if(d&&d.matches&&d.matches('[data-cfg-errors]')){A.errOpen=d.open;const peek=d.querySelector('.cfg-err-peek');if(peek)peek.textContent=peek.textContent.replace(/(Show|Hide)$/,d.open?'Hide':'Show');}},true);
  window.addEventListener('beforeunload',e=>{if(A.cfgDirty.size||A.mbDirty){e.preventDefault();e.returnValue='';}});
  document.addEventListener('DOMContentLoaded',async()=>{const au=new URLSearchParams(location.search).get('auth');if(au==='twofa'){const q=new URLSearchParams(location.search);state.authStep={kind:'twofa',ticket:q.get('t'),method:q.get('m')||'app',sentTo:q.get('to')||''};state.accountMode='in';try{history.replaceState(history.state,'',location.pathname+location.hash);}catch{}}else if(au){const m={
      welcome:['toast','Welcome! Your account is ready.'],'signed-in':['toast','You are signed in.'],
      'fb-no-email':['note','Facebook did not share your email address, and we need it for your account. <a href="/api/auth/facebook?rerequest=1">Try Facebook again and allow email</a>, or sign up with email below.'],
      'no-email':['note','Google did not share a confirmed email address, and we need it for your account. Try another Google account, or sign up with email below.'],
      cancelled:['note','Sign-in was cancelled. Choose an option below to try again.'],expired:['note','That sign-in took too long. Please try again.'],
      failed:['note','That sign-in did not work. Please try again, or sign in with email below.'],off:['note','That sign-in option is not available right now. Please sign in with email.']}[au];
      if(m){if(m[0]==='toast')setTimeout(()=>feedback(m[1]),600);else{state.authMsg=m[1];state.accountMode='in';}}try{history.replaceState(history.state,'',location.pathname+location.hash);}catch{}}
    const gm=new URLSearchParams(location.search).get('gmail');if(gm){A.tab='config';const msg={connected:'Gmail connected.',declined:'Gmail access was not allowed.',expired:'The Gmail sign-in expired. Try Connect Gmail again.',failed:'Gmail could not be connected. See Automation errors below.','not-set-up':'Gmail is not set up on the server yet.','admins-only':'Sign in as an admin to connect Gmail.'}[gm];if(msg)setTimeout(()=>feedback(msg),600);try{history.replaceState(history.state,'',location.pathname+location.hash);}catch{}}
    if(window.DataPorts?.sessionReady)await DataPorts.sessionReady;refreshAuth();
    const match=location.hash.match(/^#studio\/([^/]+)(?:\/(.+))?/);
    if(match){const route=decodeURIComponent(match[1]),value=match[2]?decodeURIComponent(match[2]):null;open(route,value?route==='community-detail'?{city:value}:route==='article'?{article:Number(value)}:route==='assumable-deal'?{id:value}:{id:Number(value)}:{},false);}
    if(window.DataPorts?.ready)await DataPorts.ready;DATA_READY=true;refreshBadge();refreshAuth();renderSiteMenu();renderSocial();
    /* Dec 26, 2026: also redraw a page opened from the menu while the data was still loading (slow phones), not only one
       opened from a link. Before, Assumable stayed on "No assumable properties yet" until the visitor left and came back. */
    if(root&&(match||state.route))paint();if(!match)MockAPI.track('view',{route:'home'});});
  window.RealEstateStudio={open,close};
})();
