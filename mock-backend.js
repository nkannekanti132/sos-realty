/**
 * SOS Realty Group / Janardhan Vangala.
 * Listing facts come from the mock Trestle feed in data-source.js.
 * Users, leads, favorites, searches, alerts, events, and assumable rows
 * come from the database. This file does not keep a browser copy of them.
 */
(function () {
  'use strict';
  const listings = [];
  const soldListings = [];
  function rebuild(){
    const all = (window.DataPorts && DataPorts.catalog) ? DataPorts.catalog() : [];
    listings.splice(0, listings.length, ...all.filter(h => h.status !== 'Sold'));
    soldListings.splice(0, soldListings.length, ...all.filter(h => h.status === 'Sold'));
  }
  rebuild();
  const guides = {
    'Las Vegas':{
      subtitle:'From the downtown Arts District to quiet west-side streets near Red Rock Canyon.',
      intro:['Searching for homes for sale in Las Vegas? Janardhan Vangala helps buyers and sellers across the city, from downtown condos to family homes with mountain views. Whether you are moving across town or across the country, you can start right here.','Below you will find listings, a market snapshot and answers to common questions. When you are ready, Janardhan can set up tours that fit your schedule.'],
      living:['Las Vegas is the county seat of Clark County and the heart of Southern Nevada. The City of Las Vegas handles services such as parks, permits and trash pickup. However, many homes with a Las Vegas mailing address sit in unincorporated Clark County, so the right office depends on the exact address.','Downtown has grown into a lively place to live. The Arts District, Fremont Street and Symphony Park draw residents who want dining and culture nearby, while the west side offers parks, golf and quick trips to Red Rock Canyon and the Spring Mountains.','Housing is broad, too: ranch homes on established streets, gated communities, golf-course properties, townhomes and high-rise condos. Part of Summerlin, one of the valley’s best-known master-planned communities, lies within the city.'],
      why:[['Mountains on the horizon','Red Rock Canyon and the Spring Mountains are a short drive from the west side.'],['A downtown with character','The Arts District, Fremont Street and Symphony Park keep the city center busy.'],['Every kind of home','Condos, townhomes, ranch homes and estates are all part of the mix.'],['No state income tax','Nevada does not tax personal income, which appeals to many movers.']],
      faqs:[['Is Las Vegas a good place to buy a home?','For many buyers, yes. Las Vegas offers a wide range of home styles, sunny weather and access to mountains and lakes. It also has no state income tax. Janardhan can compare neighborhoods with you before you tour.'],['What types of homes are for sale in Las Vegas?','You will see single-family homes, townhomes, condos and luxury estates. Some neighborhoods are gated, and many sit in master-planned communities.'],['Which school district serves Las Vegas?','The Clark County School District serves all of Clark County, including Las Vegas. Magnet and charter schools are options, too. School zones change, so always confirm the zoned school for a specific address.'],['Is the Las Vegas Strip inside the City of Las Vegas?','Mostly, no. Most of the Strip sits in unincorporated Clark County, south of the city limits. That is why your address may be Las Vegas while your services come from the county.'],['Does Nevada have a state income tax?','No. Nevada does not have a personal income tax. Property taxes still apply, and Nevada limits how fast the bill on an owner-occupied primary home can rise each year.'],['Do most Las Vegas homes have an HOA?','Many do, especially in gated and master-planned communities. Review the HOA dues, rules and reserves before you write an offer. Janardhan can help you request those documents early.'],['How do I get around Las Vegas?','Most residents drive. I-15, US-95 and the 215 Beltway connect the valley, and Harry Reid International Airport is close to the center. Public buses serve the main corridors.']]
    },
    'Henderson':{
      subtitle:'Master-planned neighborhoods, miles of trails and Lake Mead close by.',
      intro:['Looking for homes for sale in Henderson, NV? Henderson sits on the southeast side of the Las Vegas Valley and is known for master-planned neighborhoods, parks and trails, and quick access to Lake Mead.','Janardhan helps buyers compare Henderson’s many communities by home style, HOA, commute and lifestyle, then sets up tours of the homes that fit.'],
      living:['Henderson is its own city, with its own police, fire, parks and water services. Its downtown Water Street District hosts city hall, dining and community events.','Neighborhoods vary widely. Green Valley is one of the city’s established areas, while Anthem, Inspirada and Cadence are large master-planned communities with parks and community centers. MacDonald Highlands and Lake Las Vegas are known for view homes and luxury living.','Outdoor time is easy. Henderson has an extensive trail network, and the River Mountains Loop Trail links the city with Boulder City and Lake Mead National Recreation Area.'],
      why:[['Master-planned living','Anthem, Inspirada, Cadence and more pair homes with parks and community centers.'],['Parks and trails','Paths wind through neighborhoods and out toward the River Mountains.'],['Lake Mead nearby','Boating, paddling and lakeside trails are a short drive east.'],['A real downtown','The Water Street District brings dining and events to the city center.']],
      faqs:[['Is Henderson, NV a good place to buy a home?','For many buyers, yes. Henderson offers planned neighborhoods, parks and trails, and easy access to the rest of the valley. It suits families, retirees and commuters alike.'],['Is Henderson part of Las Vegas?','No. Henderson is a separate city with its own government and services. It sits in the same valley, so many residents work, shop and play across the area.'],['What types of homes are for sale in Henderson, NV?','Single-family homes, townhomes, condos, golf-course homes and luxury estates. Some neighborhoods are age-restricted, while others are gated.'],['Which schools serve Henderson?','Public schools are part of the Clark County School District. Charter and private schools are options as well, and Nevada State University has its campus in Henderson. Always confirm the zoned school for a specific address.'],['What should I know about HOAs in Henderson?','Most master-planned neighborhoods have an HOA, and some have more than one. A few areas carry special assessments in addition to dues, so review the HOA documents and title report before you commit.'],['Are there waterfront homes in Henderson?','Yes. Lake Las Vegas, a resort community within Henderson, has homes and condos along a private lake, and many hillside neighborhoods offer views across the valley.'],['How do I commute from Henderson?','The 215 Beltway and I-11 connect Henderson with the rest of the valley, so the airport and the Strip are a short drive from many neighborhoods.']]
    },
    'North Las Vegas':{
      subtitle:'Master-planned neighborhoods, big parks and room to grow on the north side of the valley.',
      intro:['Shopping for North Las Vegas homes? North Las Vegas is its own city on the north side of the valley, with neighborhoods ranging from established streets near downtown to large master-planned communities farther north.','Janardhan helps buyers compare North Las Vegas homes by layout, lot size, HOA and commute, so you can focus on the homes that truly fit.'],
      living:['The City of North Las Vegas runs its own police, fire and parks departments, plus its own library district and recreation centers.','Aliante is one of the city’s best-known master-planned communities, with a nature discovery park and golf. Craig Ranch Regional Park offers trails, sports fields, a dog park and an amphitheater for concerts.','To the northwest, Tule Springs Fossil Beds National Monument protects Ice Age fossils at the edge of the city, and Nellis Air Force Base sits just to the northeast, so many military families call the area home and VA financing comes up often.'],
      why:[['Master-planned communities','Aliante and other planned areas pair homes with parks and walking paths.'],['Regional parks','Craig Ranch Regional Park hosts concerts, sports and weekend outings.'],['Near Nellis Air Force Base','Many service members and their families live close by.'],['A growing job base','Employers in the Apex Industrial Park and along I-15 sit to the north.']],
      faqs:[['Is North Las Vegas a good place to buy a home?','For many buyers, yes. North Las Vegas offers a wide range of home styles, large parks and easy freeway access, and it appeals to first-time buyers, families and military households.'],['Is North Las Vegas a separate city from Las Vegas?','Yes. North Las Vegas has its own mayor, council and city services, though it shares the valley with Las Vegas and many residents commute across city lines.'],['What types of North Las Vegas homes are for sale?','Single-family homes, townhomes, condos and some multi-unit properties. Many homes sit in master-planned neighborhoods with an HOA.'],['Which schools serve North Las Vegas?','Public schools are part of the Clark County School District, and the College of Southern Nevada has a campus here. Always confirm the zoned school for a specific address.'],['Is North Las Vegas a good fit for military families?','It often is, because Nellis Air Force Base sits just to the northeast, and many VA loans can be assumed by a qualified buyer. Janardhan can walk you through VA-friendly listings and timelines.'],['How do I commute from North Las Vegas?','I-15 and the 215 Beltway run through the city, and US-95 is close by, so downtown Las Vegas and the airport are a straightforward drive.'],['What is there to do in North Las Vegas?','Craig Ranch Regional Park, the Aliante area and local golf, plus open desert hiking at Tule Springs Fossil Beds National Monument.']]
    },
    'Boulder City':{
      subtitle:'A historic small town beside Lake Mead, with no casinos and growth by design.',
      intro:['Interested in homes for sale in Boulder City? Boulder City is a small, historic town southeast of Las Vegas, close to Hoover Dam and Lake Mead. It feels a world away from the Strip, yet it is still part of the valley.','Because homes here come up less often, Janardhan helps buyers prepare early, so when the right home lists you are ready to move.'],
      living:['Boulder City was built in the early 1930s to house the workers who built Hoover Dam. Its historic district is listed on the National Register of Historic Places, and downtown still feels like a classic small town.','Two local rules shape life here: gaming is not allowed, which is rare in Nevada, and the controlled growth ordinance limits how many new homes can be built each year.','Recreation is the big draw. Lake Mead National Recreation Area sits next door, Hoover Dam is minutes away, Bootleg Canyon is known for mountain biking, and the River Mountains Loop Trail links the town with Henderson.'],
      why:[['Small-town history','A walkable historic downtown built in the Hoover Dam era.'],['No casinos','Gaming is not allowed here, so the pace stays quiet and local.'],['Lake Mead next door','Boating, beaches and trails sit just outside town.'],['Growth by design','Limits on new building help keep the town’s character.']],
      faqs:[['Is Boulder City a good place to buy a home?','For buyers who want a quiet, historic town near the lake, yes. Supply is limited, so it helps to plan ahead.'],['Why are there no casinos in Boulder City?','Gaming has never been allowed in Boulder City. The rule dates back to the town’s federal origins and remains in place today.'],['What is Boulder City’s controlled growth ordinance?','A local law that caps how many new residential building permits the city issues each year. New construction is limited, and existing homes make up most of the market.'],['What types of homes are for sale in Boulder City?','Historic cottages near downtown, ranch homes, golf-course homes and view homes on the hillsides, some looking out toward Lake Mead.'],['Which schools serve Boulder City?','Boulder City’s public schools are part of the Clark County School District, and the town has its own elementary, middle and high schools. Always confirm school zoning for a specific address.'],['How far is Boulder City from Las Vegas?','Roughly a half-hour drive from the Strip, depending on traffic. I-11 links the town with Henderson and the rest of the valley.'],['What is there to do in Boulder City?','Lake Mead, Hoover Dam tours, mountain biking at Bootleg Canyon, two golf courses and a historic downtown with shops, dining and events.']]
    }
  };
  const sharedFaqs = city=>[[`Can I buy a ${city} home with an assumable loan?`,'Sometimes, yes. Many FHA and VA loans can be taken over by a qualified buyer, so you may keep the seller’s rate. The loan servicer must approve you, and you cover the gap between the price and the loan balance. See the assumable homes guide for listings and a payment estimator.'],[`How do I find out what my ${city} home is worth?`,'Request a free home valuation. Janardhan reviews recent nearby sales, your home’s features and current buyer demand, then sends you a clear price range. No cost and no obligation.']];
  Object.keys(guides).forEach(k=>{guides[k].faqs=[...guides[k].faqs,...sharedFaqs(k)];});
  const communities = [
    {name:'Las Vegas',tag:'CITY ENERGY & DESERT VIEWS',description:'Downtown energy, vibrant neighborhoods, celebrated entertainment and a striking desert setting.',region:'Nevada',scene:'vegas',accent:'#bf92f1',highlight:'The Strip · neighborhoods · city life'},
    {name:'Henderson',tag:'PARKS & LAKE MEAD ACCESS',description:'Master-planned neighborhoods, parks and mountain views with convenient access to Lake Mead.',region:'Nevada',scene:'henderson',accent:'#aac8a4',highlight:'Parks · trails · master-planned living'},
    {name:'North Las Vegas',tag:'ROOM TO GROW',description:'Growing residential neighborhoods, open skies and community parks throughout the northern valley.',region:'Nevada',scene:'north',accent:'#c1bbf7',highlight:'New neighborhoods · parks · big skies'},
    {name:'Boulder City',tag:'HISTORY BY THE LAKE',description:'Historic small-town character, outdoor adventures and scenic access to Lake Mead and Hoover Dam.',region:'Nevada',scene:'boulder',accent:'#e7b37c',highlight:'Lake Mead · heritage · desert landscape'}
  ];
  communities.forEach(c=>Object.assign(c,guides[c.name]));
  const testimonials = [
    {name:'Listening first',role:'THE APPROACH',quote:'Janardhan begins with your goals and helps you weigh your options before taking the next step.'},
    {name:'Options explained',role:'BUYER GUIDANCE',quote:'From financing choices to neighborhood fit, the goal is to make each decision clearer.'},
    {name:'Thoughtful planning',role:'SELLER GUIDANCE',quote:'Pricing, preparation and timing are discussed in plain language, with your plans at the center.'}
  ];
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const offline={ok:false,success:false,error:'The database is not connected.'};
  window.MockAPI={
    listings,communities,soldListings,testimonials,
    async getListings(filters={}){await pause(50);return listings.filter(h=>(!filters.category||filters.category==='all'||h.category.includes(filters.category))&&(!filters.city||h.city.toLowerCase().includes(filters.city.toLowerCase())));},
    async getListing(id){await pause(45);return homeById(id);},
    async getTestimonials(){return testimonials;},
    /* A visitor's message (contact, home value, tour or question). Waits for the server: saved as a lead and emailed to the agent. */
    async saveInquiry(data){if(!remote.on)return offline;const res=await mutate('lead.add',data);if(!res||res.ok===false)return {success:false,error:res&&res.error||'Your message could not be sent. Please try again, or call (702) 215-1838.'};if(remote.session?.role==='admin')await pull();return {success:true,...res};},
    getFavorites(){return remote.on?remote.favorites:[];},
    toggleFavorite(id){const homeId=Number(id);if(!remote.on)return [];remote.favorites=remote.favorites.includes(homeId)?remote.favorites.filter(x=>x!==homeId):[...remote.favorites,homeId];mutate('favorite.toggle',{homeId});return remote.favorites;},
    async getAdvancedListings(filters={}){await pause(50);return listings.filter(h=>
      (!filters.city||h.city.toLowerCase().includes(String(filters.city).toLowerCase()))&&
      (!filters.keyword||(h.name+' '+h.city+' '+h.description).toLowerCase().includes(String(filters.keyword).toLowerCase()))&&
      (!filters.minPrice||h.price>=Number(filters.minPrice))&&(!filters.maxPrice||h.price<=Number(filters.maxPrice))&&
      (!filters.minBeds||h.beds>=Number(filters.minBeds))&&(!filters.minBaths||h.baths>=Number(filters.minBaths))&&
      (!filters.minSqft||h.sqft>=Number(filters.minSqft))&&(!filters.type||h.type===filters.type)&&
      (!filters.openOnly||Boolean(h.openHouse))&&(!filters.featuredOnly||h.featured)&&
      (!filters.newOnly||h.newListing)&&(!filters.assumableOnly||h.assumable)
    ).sort((a,b)=>filters.sort==='price-asc'?a.price-b.price:filters.sort==='price-desc'?b.price-a.price:a.id-b.id);},
    getSavedSearches(){return remote.on?remote.searches:[];},
    async saveSearch(data){if(!remote.on)return offline;const v={...data,id:'S-'+Date.now(),createdAt:new Date().toISOString()};remote.searches=[v,...remote.searches];const {id,createdAt,...rest}=v;mutate('search.save',{id,createdAt,data:rest});return v;},
    removeSavedSearch(id){if(!remote.on)return;remote.searches=remote.searches.filter(x=>String(x.id)!==String(id));mutate('search.remove',{id});},
    getAlerts(){return remote.on?remote.alerts:[];},
    async subscribeAlerts(data){if(!remote.on)return offline;const v={...data,id:'A-'+Date.now(),active:true,createdAt:new Date().toISOString()};remote.alerts=[v,...remote.alerts];const {id,active,createdAt,...rest}=v;mutate('alert.save',{id,createdAt,data:rest});return v;},
    rebuildListings(){rebuild();},
    // Work Hours (Dec 29, 2026): work.get / work.set, admins only.
    // Accounts to review (Dec 29, 2026): no argument lists them; {id, decision:'link'|'different'} decides one.
    accountMatches(decide){if(!remote.on)return offline;return decide?mutate('match.decide',decide):mutate('match.list',{});},
    work(action,payload){if(!remote.on)return offline;return mutate('work.'+action,payload||{});},
    removeAlert(id){if(!remote.on)return [];remote.alerts=remote.alerts.filter(x=>String(x.id)!==String(id));mutate('alert.remove',{id});return remote.alerts;},
    // Admin: one user's saved homes, searches and alerts; kind favorite|search|alert to delete one (QA CHR-02).
    userActivity(userId,remove){if(!remote.on)return offline;return remove?mutate('user.activity.remove',{userId,...remove}):mutate('user.activity',{userId});},
    toggleAlert(id){if(!remote.on)return [];remote.alerts.forEach(x=>{if(String(x.id)===String(id))x.active=!x.active});mutate('alert.toggle',{id});return remote.alerts;}
  };

  /* DEV COPY ONLY: keep these two test accounts here permanently. They show as one-tap buttons on the
     Sign in page (omnipress.js, "Database accounts" box) so testing is quick.
     PROD COPY: remove them (empty this list) and change the admin password, because anyone can see them.
     Accounts below only pre-fill the sign-in form. The user rows live in the database. */
  const DEMO_USERS=[
    {email:'admin@sosrealty.demo',password:'Admin@2026',role:'admin',name:'Janardhan Vangala'},
    {email:'buyer@sosrealty.demo',password:'Buyer@2026',role:'user',name:'Alex Morgan'}
  ];
  const LEAD_STATUSES=['New','Contacted','Nurturing','Touring','Under contract','Closed','Past client','Lost'];
  const homeById=id=>listings.find(h=>h.id===Number(id))||soldListings.find(h=>h.id===Number(id))||(window.DataPorts&&DataPorts.recallHome&&DataPorts.recallHome(id))||null;
  const users=()=>remote.users||[];
  const publicUser=u=>u?(({password,...rest})=>rest)(u):null;
  /* Keep these lists in step with worker.js. Priority 1 is the most urgent. */
  const TASK_PRIORITIES=['1','2','3','4','5'];
  const TASK_FREQUENCIES=['One-time','Daily','Weekly','Semi-monthly','Monthly','Quarterly','Yearly'];
  const TASK_STATUSES=['Not started','In progress','Waiting','Done'];
  const TASK_CATEGORIES=['Personal Tasks','Loans','Homes','Both Home and Loan','Personal Finances','Website Tasks','Other'];
  const TASK_OWNERS=['Janardhan Vangala','Neetha Vangala'];
  const remote={on:false,users:null,leads:null,favorites:null,searches:null,alerts:null,events:null,tasks:[],session:null,review:[],flags:[],gmail:null,autoErrors:[],audit:[],dnc:[]};
  const USER_KEY='sos_user';
  function rememberUser(user){
    remote.session=user||null;
    try{if(user)localStorage.setItem(USER_KEY,JSON.stringify(user));else localStorage.removeItem(USER_KEY);}catch{}
  }
  try{const saved=JSON.parse(localStorage.getItem(USER_KEY)||'null');if(saved&&saved.email)remote.session=saved;}catch{}
  /* Assumable review, feature flags, Gmail status and automation errors. The Worker sends the full set only to an admin session. */
  const takeAutomation=s=>{remote.review=s.assumable_review||[];remote.reviewCounts=s.assumable_review_counts||null;remote.reviewArchive=null;remote.flags=s.flags||[];remote.gmail=s.gmail||null;remote.autoErrors=s.automation_errors||[];remote.audit=s.audit_log||[];remote.dnc=s.do_not_contact||[];remote.feed=s.feed||null;remote.greetings=s.greetings||null;remote.payments=s.closedPayments||[];remote.loanPays=s.loanPayments||[];remote.rentals=s.rentals||[];remote.rentalScan=s.rentalScan||null;remote.siteMenu=s.siteMenu||null;remote.investor=s.investor||null;remote.teasers=s.investorTeasers||null;remote.agreements=s.investorAgreements||[];};
  /* Turnstile bot check (Dec 30, 2026): when Admin → Configurations → Security turns it on, an almost invisible
     Cloudflare widget gives a one-time token, sent with Create account and website messages. */
  const TS={token:'',id:null,key:''};
  const tsHeader=()=>{const t=TS.token;if(t&&window.turnstile&&TS.id!=null){TS.token='';try{window.turnstile.reset(TS.id);}catch{}}return t?{'x-turnstile':t}:{};};
  function tsSetup(){const key=window.DataPorts&&DataPorts.siteFlags&&DataPorts.siteFlags().turnstile;if(!key||TS.key===key)return;TS.key=key;
    window.__tsReady=()=>{const box=document.createElement('div');box.id='tsBox';box.style.cssText='position:fixed;right:12px;bottom:12px;z-index:2147483001';document.body.appendChild(box);
      TS.id=window.turnstile.render(box,{sitekey:key,appearance:'interaction-only','refresh-expired':'auto',callback:t=>{TS.token=t;},'expired-callback':()=>{TS.token='';},'error-callback':()=>{TS.token='';}});};
    const sc=document.createElement('script');sc.src='https://challenges.cloudflare.com/turnstile/v0/api.js?onload=__tsReady&render=explicit';sc.async=true;document.head.appendChild(sc);}
  {let n=0;const iv=setInterval(()=>{n++;try{tsSetup();}catch{}if(TS.key||n>40)clearInterval(iv);},1500);}
  const mutate=(action,payload)=>fetch('/api/mutate',{method:'POST',credentials:'include',headers:{'content-type':'application/json',...(action==='lead.add'?tsHeader():{})},body:JSON.stringify({action,payload})}).then(async r=>{const data=await r.json().catch(()=>({ok:false,error:'The database did not answer.'}));if((r.status===401||r.status===403)&&remote.session)setTimeout(()=>pull(),0);return (!r.ok||data.ok===false)?{...(data&&typeof data==='object'?data:{}),ok:false,error:data.error||'The database rejected that edit.'}:data;}).catch(()=>offline);
  /* Dropdown lists from Admin → Dropdowns (admins only; others keep the built-in lists). The older list names
     (MockAPI.LOAN_TYPES …) are kept in step so every form and filter uses the maintained lists. */
  const DD_PROPS={'task.priority':'TASK_PRIORITIES','task.status':'TASK_STATUSES','task.category':'TASK_CATEGORIES','task.owner':'TASK_OWNERS',
    'loan.loanType':'LOAN_TYPES','loan.loanPurpose':'LOAN_PURPOSES','loan.occupancy':'OCCUPANCY_TYPES','loan.structure':'HOUSE_STRUCTURES','loan.channel':'LOAN_CHANNELS','loan.compPaid':'COMP_PAID',
    'home.financing':'CLOSED_FINANCING','home.rateType':'CLOSED_RATE_TYPES','home.buydown':'CLOSED_BUYDOWNS'};
  const DD_FALLBACK={'loan.newConstruction':['Yes','No'],'loan.appraisalWaiver':['Yes','No'],'home.newConstruction':['Yes','No'],'loan.rateType':['Fixed','ARM'],
    'loan.loanTerm':['30','25','20','15','10','40'],'home.loanTerm':['30','25','20','15','10','40'],'loan.buydown':['None','1-0','2-1','3-2-1','Permanent']};
  let DD_DEF=null;
  function applyDropdowns(s){const A=window.MockAPI;if(!A)return;if(!DD_DEF){DD_DEF={};for(const p of Object.values(DD_PROPS))DD_DEF[p]=A[p];}
    remote.dropdowns=s&&s.dropdowns||null;const L=remote.dropdowns&&remote.dropdowns.lists||{};
    for(const [k,p] of Object.entries(DD_PROPS))A[p]=L[k]||DD_DEF[p];}
  async function pull(){const ok=await DataPorts.connect();if(!ok||!DataPorts.remoteState)return offline;const s=DataPorts.remoteState;remote.on=true;applyDropdowns(s);remote.smsReady=!!s.smsReady;remote.myPages=s.myPages||[];remote.userPages=s.userPages||null;remote.shareablePages=s.shareablePages||null;remote.adminMenu=s.adminMenu||null;remote.crmLayout=s.crmLayout||null;remote.layouts=s.layouts||{};remote.users=s.users;remote.leads=s.leads;remote.favorites=s.favorites||[];remote.searches=s.savedSearches||[];remote.alerts=s.alerts||[];remote.events=s.events||[];remote.tasks=s.tasks||[];remote.deletedTasks=s.deletedTasks||[];remote.taskAudit=s.taskAudit||[];remote.deals=s.builderDeals||[];remote.dealTypes=s.dealTypes||[];remote.closed=s.closedHomes||[];remote.partners=s.realtorPartners||[];remote.vendors=s.vendors||[];remote.showings=s.showings||[];remote.showingChoices=s.showingChoices||null;remote.partnerChoices=s.partnerChoices||null;remote.loans=s.closedLoans||[];remote.lost=s.lostLoans||[];remote.refi=s.refi||null;remote.builderRates=s.builderRates||null;takeAutomation(s);if(s.user)rememberUser(s.user);else if(remote.session){const was=remote.session;rememberUser(null);remote.sessionEnded=s.sessionEnded||{reason:'expired'};window.dispatchEvent(new CustomEvent('sos-session-ended',{detail:{...remote.sessionEnded,user:was}}));}rebuild();return {ok:true};}
  const localDay=value=>{const d=value instanceof Date?value:new Date(value);if(Number.isNaN(d.getTime()))return '';return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  const clientId=()=>{const m=document.cookie.match(/(?:^|; )sos_client=([^;]+)/);return m?decodeURIComponent(m[1]):'';};
  Object.assign(window.MockAPI,{
    LEAD_STATUSES,DEMO_USERS,
    customFields(){return DataPorts.db.fields.list();},
    customCategories(){return DataPorts.db.categories.list();},
    async createCategory(input){const res=await DataPorts.db.categories.create(input);if(!res||res.ok===false){await pull();return res||offline;}rebuild();return res;},
    async createField(input){const res=await DataPorts.db.fields.create(input);if(!res||res.ok===false){await pull();return res||offline;}rebuild();return res;},
    currentUser(){return remote.session;},
    sessionPending(){return !remote.session&&!(window.DataPorts&&DataPorts.sessionChecked);},
    async waitDb(){if(remote.on)return true;try{await (DataPorts.ready||DataPorts.sessionReady);}catch{}return remote.on;},
    /* Two-step sign-in: the second step, a code resend, and the account settings. */
    async twofaVerify(ticket,code,backup,trust){const data=await fetch('/api/auth/2fa',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(backup?{ticket,backupCode:code,trust}:{ticket,code,trust})}).then(r=>r.json()).catch(()=>offline);
      if(!data.ok)return data;rememberUser(data.user);const state=await (await fetch('/api/state',{credentials:'include'})).json();remote.favorites=state.favorites;remote.searches=state.savedSearches;remote.alerts=state.alerts;remote.tasks=state.tasks||[];await pull();this.track('sign-in',{role:data.user.role,twofa:true});return data;},
    async twofaResend(ticket){return fetch('/api/auth/2fa/resend',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({ticket})}).then(r=>r.json()).catch(()=>offline);},
    async twofa(action,payload){if(!remote.on)return offline;const res=await mutate('twofa.'+action,payload||{});if(res&&res.user&&remote.session)remote.session={...remote.session,...res.user};return res;},
    async signIn(email,password){if(!(await this.waitDb()))return offline;const data=await fetch('/api/auth/sign-in',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})}).then(r=>r.json()).catch(()=>offline);if(!data.ok||data.needCode)return data;rememberUser(data.user);const state=await (await fetch('/api/state',{credentials:'include'})).json();remote.favorites=state.favorites;remote.searches=state.savedSearches;remote.alerts=state.alerts;remote.tasks=state.tasks||[];await pull();this.track('sign-in',{role:data.user.role});return data;},
    async signUp({name,email,phone,password,terms}){if(!(await this.waitDb()))return offline;const data=await fetch('/api/auth/sign-up',{method:'POST',credentials:'include',headers:{'content-type':'application/json',...tsHeader()},body:JSON.stringify({name,email,phone,password,terms:terms===true||terms==='on'})}).then(r=>r.json()).catch(()=>offline);if(!data.ok||data.needCode)return data;remote.users=[...(remote.users||[]),data.user];rememberUser(data.user);await pull();this.track('sign-up',{});return data;},
    /* Email verification step: the 6-digit OTP code emailed via Cloudflare. */
    async verifyCode(ticket,code){if(!(await this.waitDb()))return offline;const data=await fetch('/api/auth/verify',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({ticket,code})}).then(r=>r.json()).catch(()=>offline);if(!data.ok||data.needPassword)return data;rememberUser(data.user);await pull();this.track(data.created?'sign-up':'sign-in',{role:data.user.role});return data;},
    async resendCode(ticket){if(!remote.on)return offline;return fetch('/api/auth/resend',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({ticket})}).then(r=>r.json()).catch(()=>offline);},
    async forgotPassword(email){if(!remote.on)return offline;return fetch('/api/auth/forgot-password',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({email})}).then(r=>r.json()).catch(()=>offline);},
    /* Email first (Dec 30, 2026): after the email code, choose the password; this signs in. */
    async setPassword(ticket,token,password){if(!(await this.waitDb()))return offline;const data=await fetch('/api/auth/set-password',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({ticket,token,password})}).then(r=>r.json()).catch(()=>offline);if(!data.ok)return data;remote.users=[...(remote.users||[]).filter(u=>u.id!==data.user.id),data.user];rememberUser(data.user);await pull();this.track('sign-up',{});return data;},
    async resetPassword({email,code,password}){if(!remote.on)return offline;return fetch('/api/auth/reset-password',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({email,code,password})}).then(r=>r.json()).catch(()=>offline);},
    async saveProfile(name){if(!remote.on)return offline;const res=await mutate('profile.save',{name});if(res.ok&&remote.session)remote.session={...remote.session,name:res.name};return res;},
    async changePassword(current,password){if(!remote.on)return offline;const res=await mutate('profile.password',{current,password});if(res.ok&&remote.session)remote.session={...remote.session,hasPassword:true};return res;},
    smsReady(){return !!remote.smsReady;},
    async phoneStart(phone){if(!remote.on)return offline;return mutate('phone.start',{phone});},
    async phoneVerify(phone,code){if(!remote.on)return offline;const res=await mutate('phone.verify',{phone,code});if(res.ok&&remote.session)remote.session={...remote.session,phone:res.phone,phoneVerified:true};return res;},
    async removePhone(){if(!remote.on)return offline;const res=await mutate('profile.phone',{phone:''});if(res.ok&&remote.session)remote.session={...remote.session,phone:'',phoneVerified:false};return res;},
    async savePhone(phone){if(!remote.on)return offline;const res=await mutate('profile.phone',{phone});if(res.ok&&remote.session)remote.session={...remote.session,phone:res.phone};return res;},
    // QA issue CHR-17 (Dec 28, 2026): personal details typed into any form are cleared at once, and the page always reloads.
    signOut(){rememberUser(null);remote.tasks=[];try{document.querySelectorAll('form input[type=email],form input[type=tel],form input[name=name],form input[name=firstName],form input[name=lastName],form input[name=phone],form input[name=email],form textarea[name=message]').forEach(i=>{i.value='';});}catch{}
      fetch('/api/auth/sign-out',{method:'POST',credentials:'include'}).catch(()=>{}).then(()=>location.reload());},
    getUsers(){return users().map(publicUser);},
    async updateUser(id,patch){if(!remote.on)return offline;const all=users();const u=all.find(x=>x.id===Number(id));if(u)Object.assign(u,patch);remote.users=all;const res=await mutate('user.update',{id:Number(id),role:patch.role});if(!res.ok)await pull();return res;},
    async deleteUser(id){if(!remote.on)return offline;remote.users=users().filter(u=>u.id!==Number(id));const res=await mutate('user.delete',{id:Number(id)});if(!res.ok)await pull();return res;},
    async updateListing(id,patch){
      const h=homeById(id);if(!h)return {ok:false,error:'That listing is not in the admin list.'};
      if(!remote.on)return offline;
      const key=h.listingKey,db=DataPorts.db,replace=!!patch.replace;
      db.hold(true);
      try{
        if(patch.assumable===false)db.assumable.remove(key);
        else {
          const row={};
          if(replace||(patch.assumableRate!=null&&patch.assumableRate!==''))row.interest_rate=patch.assumableRate;
          if(replace||(patch.loanBalance!=null&&patch.loanBalance!==''))row.remaining_balance=patch.loanBalance;
          if(replace||(patch.downPayment!=null&&patch.downPayment!==''))row.down_payment_required=patch.downPayment;
          if(replace||patch.rentalRestrictions)row.rental_restrictions=patch.rentalRestrictions;
          if(replace||patch.nonVaBuyers)row.non_va_buyers=patch.nonVaBuyers;
          if(replace||(patch.monthlyPayment!=null&&patch.monthlyPayment!==''))row.monthly_payment=patch.monthlyPayment;
          if(replace||(patch.loanTermMonths!=null&&patch.loanTermMonths!==''))row.balance_loan_term=patch.loanTermMonths;
          if(patch.assumable===true||Object.keys(row).length)db.assumable.save(key,row,{replace});
        }
        if(patch.loanType!=null){const f=db.fields.list().find(x=>x.name==='Loan program');if(f)db.values.set(key,f.id,patch.loanType);}
        if(Array.isArray(patch.verified)){
          db.fields.list().filter(f=>f.category_id==='cat-verification').forEach(f=>db.values.set(key,f.id,patch.verified.includes(f.name)?'Yes':''));
        }
        if(patch.customValues)Object.entries(patch.customValues).forEach(([fieldId,value])=>db.values.set(key,fieldId,value));
      }finally{db.hold(false);}
      const res=await db.persistListing(key,{removed:patch.assumable===false});
      if(!res||res.ok===false){await pull();return res||offline;}
      rebuild();
      return {ok:true};
    },
    async resetListing(id){const h=homeById(id);if(!h)return {ok:false,error:'That listing is not in the admin list.'};if(!remote.on)return offline;const res=await DataPorts.db.assumable.reset(h.listingKey);if(!res||res.ok===false){await pull();return res||offline;}rebuild();return {ok:true};},
    isEdited(id){const h=homeById(id);return h?DataPorts.db.assumable.isEdited(h.listingKey):false;},
    getLeads(){return remote.on?remote.leads:[];},
    /* Duplicate contacts: merge into one, or remember that a group is not a duplicate. */
    /* Backups (admin): list saved copies, save one now, read the current rows of one table, restore rows. */
    async backupList(){const res=await mutate('backup.list',{});return res;},
    async backupSave(label){return mutate('backup.save',{label});},
    async backupTable(table){const r=await fetch('/api/backup?table='+encodeURIComponent(table),{credentials:'include',cache:'no-store'});return r.ok?r.json():null;},
    async backupRestore(table,rows,mode,source){const res=await mutate('backup.restore',{table,rows,mode,source});await pull();return res;},
    /* Spelling: words added to the dictionary (shared for admins; this browser only for visitors). */
    getAgentIds(){return (DataPorts.remoteState&&DataPorts.remoteState.agentIds)||null;},
    async saveAgentIds(v){const res=await mutate('agentids.save',v);if(res&&res.ok&&DataPorts.remoteState)DataPorts.remoteState.agentIds=res.agentIds;return res;},
    getSpellWords(){let local=[];try{local=JSON.parse(localStorage.getItem('sos-spell-words')||'[]');}catch{}return [...((DataPorts.remoteState&&DataPorts.remoteState.spellWords)||[]),...local];},
    async addSpellWord(word){const w=String(word).toLowerCase();if(remote.on&&remote.session?.role==='admin'){const res=await mutate('spell.add',{word:w});if(res&&res.ok&&DataPorts.remoteState)DataPorts.remoteState.spellWords=res.spellWords;return res;}
      try{const l=JSON.parse(localStorage.getItem('sos-spell-words')||'[]');l.push(w);localStorage.setItem('sos-spell-words',JSON.stringify([...new Set(l)]));}catch{}return {ok:true};},
    getNotDuplicates(){return (DataPorts.remoteState&&DataPorts.remoteState.crm&&DataPorts.remoteState.crm.notDuplicates)||[];},
    async mergeLeads(keep,remove,opts={}){if(!remote.on)return offline;const res=await mutate('lead.merge',{keep,remove});if(opts.pull!==false||!res||res.ok===false)await pull();return res;},
    async notDuplicate(ids,undo){if(!remote.on)return offline;const res=await mutate('lead.notdup',{ids,undo:!!undo});await pull();return res;},
    /* ---------- Assumable review, configuration and automation ---------- */
    isAdminSession(){return remote.session?.role==='admin';},
    getReview(){if(!this.isAdminSession())return [];if(remote.reviewArchive){if(remote.reviewAll&&remote.reviewAll.src===remote.review&&remote.reviewAll.arc===remote.reviewArchive)return remote.reviewAll.rows;const rows=[...remote.review,...remote.reviewArchive];remote.reviewAll={src:remote.review,arc:remote.reviewArchive,rows};return rows;}return remote.review;},
    /* Dec 25, 2026: Rejected and Off market review rows come only on request (they are most of the list). */
    reviewCounts(){return this.isAdminSession()?remote.reviewCounts:null;},
    reviewArchiveLoaded(){return !!remote.reviewArchive;},
    async loadReviewArchive(){if(!remote.on||!this.isAdminSession())return offline;if(remote.reviewArchive)return {ok:true};const res=await mutate('review.archive',{});if(res&&res.ok)remote.reviewArchive=res.rows||[];return res;},
    getFlags(){return this.isAdminSession()?remote.flags:[];},
    flag(key){const f=remote.flags.find(x=>x.key===key);return f?f.value:null;},
    getGmail(){return remote.gmail;},
    getAutomationErrors(){return this.isAdminSession()?remote.autoErrors:[];},
    getAudit(){return this.isAdminSession()?remote.audit:[];},
    getDoNotContact(){return remote.dnc;},
    getFeed(){return remote.feed;},
    getAdminMenu(){return remote.adminMenu||null;},
    getCrmLayout(){return remote.crmLayout||null;},
    getLayout(screen){return (remote.layouts||{})[screen]||null;},
    async saveLayout(screen,layout){if(!remote.on)return offline;remote.layouts={...(remote.layouts||{}),[screen]:layout};const res=await mutate('layout.save',{screen,layout});if(res&&res.ok)remote.layouts[screen]=res.layout;return res;},
    async resetLayout(screen){if(!remote.on)return offline;if(remote.layouts)delete remote.layouts[screen];return mutate('layout.reset',{screen});},
    async saveCrmLayout(layout){if(!remote.on)return offline;remote.crmLayout=layout;const res=await mutate('crmlayout.save',{layout});if(res&&res.ok)remote.crmLayout=res.layout;return res;},
    async resetCrmLayout(){if(!remote.on)return offline;remote.crmLayout=null;return mutate('crmlayout.reset',{});},
    async saveAdminMenu(items){if(!remote.on)return offline;const res=await mutate('adminmenu.save',{items});if(res&&res.ok)remote.adminMenu=res.items;return res;},
    async resetAdminMenu(){if(!remote.on)return offline;const res=await mutate('adminmenu.reset',{});if(res&&res.ok)remote.adminMenu=null;return res;},
    async pullPriceChanges(refresh){if(!remote.on)return offline;return mutate('prices.pull',refresh?{refresh:true}:{});},
    /* Public Price Changes page (flagged listings only after an admin shows them), and the admin decision. */
    async publicPriceChanges(){return mutate('prices.public',{});},
    async priceReview(key,decision,sig){if(!remote.on)return offline;return mutate('prices.review',{key,decision:decision||'',sig:sig||''});},
    /* Force a pull of the live Trestle feed. Until Trestle is connected, the mock feed is scanned instead. */
    async pullFeed(){if(!remote.on)return offline;const res=await mutate('feed.pull',{});if(res&&res.ok&&res.notConnected){const mock=await this.runDetection();return {...mock,mock:true};}await pull();return res;},
    refresh(){return pull();},
    mutateRaw(action,payload){return remote.on?mutate(action,payload):Promise.resolve({ok:false,error:'The database is not connected.'});},
    async runDetection(){if(!remote.on)return offline;let listings;try{listings=await DataPorts.feedForScan();}catch(err){return {ok:false,error:'The listing feed could not be read: '+(err.message||err)};}
      const res=await mutate('assumable.scan',{listings});await pull();return res;},
    async reviewAction(op,keys,extra={}){if(!remote.on)return offline;const res=await mutate('assumable.review',{op,keys:[].concat(keys),...extra});await pull();return res;},
    /* Website menu (Admin → Website menu). null = the default menu written in index.html. */
    getSiteMenu(){return remote.siteMenu!==undefined?remote.siteMenu:(DataPorts.remoteState&&DataPorts.remoteState.siteMenu)||null;},
    async saveSiteMenu(menu){if(!remote.on)return offline;const res=await mutate('menu.save',{menu});await pull();return res;},
    async resetSiteMenu(){if(!remote.on)return offline;const res=await mutate('menu.reset',{});await pull();return res;},
    async saveFlag(key,value){if(!remote.on)return offline;const res=await mutate('flag.save',{key,value});await pull();return res;},
    async resetFlag(key){if(!remote.on)return offline;const res=await mutate('flag.reset',{key});await pull();return res;},
    async dismissAutomationError(id){if(!remote.on)return offline;const res=await mutate('automation.dismiss',id==='all'?{all:true}:{id});await pull();return res;},
    async sendTestEmail(payload){if(!remote.on)return offline;const res=await mutate('email.test',payload);await pull();return res;},
    async sendTestAlert(){if(!remote.on)return offline;const res=await mutate('alert.test',{});await pull();return res;},
    async disconnectGmail(){if(!remote.on)return offline;const res=await mutate('gmail.disconnect',{});await pull();return res;},
    TASK_PRIORITIES,TASK_FREQUENCIES,TASK_STATUSES,TASK_CATEGORIES,TASK_OWNERS,
    /* Tasks are admin-only. The Worker sends them only to an admin session and rejects edits from anyone else. */
    getTasks(){return remote.on&&remote.session?.role==='admin'?remote.tasks:[];},
    async saveTask(task){if(!remote.on)return offline;const res=await mutate('task.save',task);if(res&&res.ok&&res.task)this.mergeTaskHistory(res.task.id,res.history);if(!res||res.ok===false){await pull();return res||offline;}const i=remote.tasks.findIndex(t=>t.id===res.task.id);if(i>=0)remote.tasks[i]=res.task;else remote.tasks.push(res.task);if(res.next&&!remote.tasks.some(t=>t.id===res.next.id))remote.tasks.push(res.next);return res;},
    /* Running notes: add / edit / delete one note; the server stamps the date and time. */
    async taskNote(kind,payload){if(!remote.on)return offline;const res=await mutate('task.note.'+kind,payload);if(res&&res.ok&&res.task)this.mergeTaskHistory(res.task.id,res.history);if(!res||res.ok===false){await pull();return res||offline;}const i=remote.tasks.findIndex(t=>t.id===res.task.id);if(i>=0)remote.tasks[i]=res.task;return res;},
    async deleteTask(id){if(!remote.on)return offline;remote.tasks=remote.tasks.filter(t=>t.id!==id);const res=await mutate('task.delete',{id});await pull();return res;},
    /* Recently deleted tasks (30 days) and restoring one. */
    getDeletedTasks(){return this.isAdminSession()?(remote.deletedTasks||[]):[];},
    /* Save only what changed on an existing task (with the values this page started from), so a change made on
       another device to other fields is kept. A clash on the same field comes back as {conflict:true}. */
    async patchTask(task,changes){const keys=Object.keys(changes).filter(k=>String(changes[k]??'')!==String(task[k]??''));if(!task||!task.id||!keys.length)return {ok:true,task,unchanged:true};
      return this.saveTask({id:task.id,...Object.fromEntries(keys.map(k=>[k,changes[k]])),fields:keys,orig:Object.fromEntries(keys.map(k=>[k,task[k]??'']))});},
    getTaskAudit(){return this.isAdminSession()?(remote.taskAudit||[]):[];},
    mergeTaskHistory(id,h){if(!id||!Array.isArray(h))return;remote.taskAudit=[...h,...(remote.taskAudit||[]).filter(x=>!String(x.target||'').startsWith(id+' '))];},
    async restoreTask(id){if(!remote.on)return offline;const res=await mutate('task.restore',{id});await pull();return res;},
    /* ---------- Closed Homes (admin only) ---------- */
    /* Turnkey rentals: the public gets posted ones only; admins get every detection. */
    /* Investor access: whether this visitor sees full assumable / rental details, the locked teasers if not, and (admins) who signed. */
    investor(){return remote.investor;},
    teasers(){return remote.teasers;},
    getInvestorAgreements(){return remote.agreements||[];},
    async agreeInvestor(signedName,version,agree){if(!remote.on)return offline;const res=await mutate('investor.agree',{signedName,version,agree});if(res&&res.ok!==false)await pull();return res;},
    async revokeInvestor(id){if(!remote.on)return offline;const res=await mutate('investor.revoke',{id});await pull();return res;},
    getRentals(){return remote.rentals||[];},
    getRentalScan(){return remote.rentalScan;},
    async rentalReview(op,key){if(!remote.on)return offline;const res=await mutate('rental.review',{op,key});await pull();return res;},
    async saveRental(key,data){if(!remote.on)return offline;const res=await mutate('rental.save',{key,...data});await pull();return res;},
    async importRows(table,rows){if(!remote.on)return offline;return mutate('import.rows',{table,rows});},
    async reload(){if(!remote.on)return offline;return pull();},
    getLoanPayments(){return remote.on&&remote.session?.role==='admin'?(remote.loanPays||[]):[];},
    LP_CHANNELS:['NDC','LF','Broker'],LP_EMPLOYMENT:['W2','1099','LF'],LP_STATUSES:['Pending','Partially Paid','Paid','On Hold'],
    async saveLoanPayment(row){if(!remote.on)return offline;const res=await mutate('loanpay.save',row);await pull();return res;},
    async deleteLoanPayment(id){if(!remote.on)return offline;const res=await mutate('loanpay.delete',{id});await pull();return res;},
    getPayments(){return remote.on&&remote.session?.role==='admin'?(remote.payments||[]):[];},
    JANA_STATUSES:['Pending','Partially Received','Received','On Hold'],NEETHA_STATUSES:['Pending','Partially Paid','Paid','On Hold'],
    async savePayment(row){if(!remote.on)return offline;const res=await mutate('payment.save',row);await pull();return res;},
    async deletePayment(id){if(!remote.on)return offline;const res=await mutate('payment.delete',{id});await pull();return res;},
    getGreetings(){return remote.on&&remote.session?.role==='admin'?remote.greetings:null;},
    async runGreetings(){if(!remote.on)return offline;const res=await mutate('greeting.run',{});await pull();return res;},
    async sendGreeting(kind,leadId,refId){if(!remote.on)return offline;const res=await mutate('greeting.send',{kind,leadId,refId:refId||''});await pull();return res;},
    getClosedLoans(){return remote.on&&remote.session?.role==='admin'?(remote.loans||[]):[];},
    /* Lost Clients (loans that closed with another lender) and Refi Opportunities (refi.js on the server). */
    getLostLoans(){return remote.on&&remote.session?.role==='admin'?(remote.lost||[]):[];},
    async saveLostLoan(row){if(!remote.on)return offline;const res=await mutate('lostloan.save',row);await pull();return res;},
    async deleteLostLoan(id){if(!remote.on)return offline;const res=await mutate('lostloan.delete',{id});await pull();return res;},
    /* Builder Rate Offers (builder-rates.js). */
    getBuilderRates(){return remote.on&&remote.session?.role==='admin'?remote.builderRates:null;},
    async builderRates(action,payload){if(!remote.on)return offline;const res=await mutate('builderrates.'+action,payload||{});await pull();return res;},
    getRefi(){return remote.on&&remote.session?.role==='admin'?remote.refi:null;},
    async saveRefiRate(row){if(!remote.on)return offline;const res=await mutate('refi.rate.save',row);await pull();return res;},
    async deleteRefiRate(id){if(!remote.on)return offline;const res=await mutate('refi.rate.delete',{id});await pull();return res;},
    async saveRefiSettings(row){if(!remote.on)return offline;const res=await mutate('refi.settings.save',row);await pull();return res;},
    async resetRefiSettings(){if(!remote.on)return offline;const res=await mutate('refi.settings.reset',{});await pull();return res;},
    async refiTrack(refId,status,note){if(!remote.on)return offline;const res=await mutate('refi.track',{refId,status:status||'',note:note||''});await pull();return res;},
    async refiTasks(refIds){if(!remote.on)return offline;const res=await mutate('refi.tasks',{refIds});await pull();return res;},
    /* A dropdown list by key (e.g. 'loan.lender'); with current, a value the record already has is kept as a choice. */
    dd(key,current){const L=remote.dropdowns&&remote.dropdowns.lists||{};let list=L[key]||(DD_PROPS[key]&&(DD_DEF?DD_DEF[DD_PROPS[key]]:window.MockAPI[DD_PROPS[key]]))||DD_FALLBACK[key]||[];
      const c=current==null?'':String(current).trim();if(c&&!list.some(v=>v.toLowerCase()===c.toLowerCase()))list=[...list,c];return list;},
    getDropdowns(){return remote.on&&remote.session?.role==='admin'?remote.dropdowns:null;},
    async saveDropdown(key,values){if(!remote.on)return offline;const res=await mutate('dropdown.save',{key,values});await pull();return res;},
    async resetDropdown(key){if(!remote.on)return offline;const res=await mutate('dropdown.reset',{key});await pull();return res;},
    LOAN_TYPES:['Conventional','FHA','VA','USDA','Jumbo','Non-QM','DSCR','HELOC','Other'],LOAN_CHANNELS:['NDC','Broker','Loan Factory'],COMP_PAID:['Borrower Paid Comp','Lender Comp'],LOAN_PURPOSES:['Purchase','Rate/Term Refinance','Cash-Out Refinance','Streamline Refinance','Construction','Other'],OCCUPANCY_TYPES:['Primary Residence','Second Home','Investment Property'],HOUSE_STRUCTURES:['Single Family','Townhouse','Condo','PUD','2-4 Unit','Manufactured','Other'],
    async saveClosedLoan(row){if(!remote.on)return offline;const res=await mutate('closedloan.save',row);await pull();return res;},
    /* Dec 30, 2026: move a closed loan / closed home to another contact. */
    async relinkClosedLoan(id,leadId){if(!remote.on)return offline;const res=await mutate('closedloan.relink',{id,leadId});await pull();return res;},
    async relinkClosed(id,leadId){if(!remote.on)return offline;const res=await mutate('closed.relink',{id,leadId});await pull();return res;},
    async deleteAllClosedLoans(confirm){if(!remote.on)return offline;const res=await mutate('closedloan.deleteAll',confirm?{confirm}:{});if(res&&res.ok&&!res.preview)await pull();return res;},
    async deleteClosedLoan(id){if(!remote.on)return offline;remote.loans=(remote.loans||[]).filter(c=>c.id!==id);const res=await mutate('closedloan.delete',{id});await pull();return res;},
    /* CPAs and Attorneys (kind 'cpa' or 'attorney'). */
    /* Showings: homes on a buyer's list (admins: all; a signed-in buyer: their own). */
    getShowings(leadId){const all=remote.on?(remote.showings||[]):[];return leadId?all.filter(h=>h.leadId===leadId):all;},
    showingChoices(){return remote.showingChoices||{stages:['Suggested','Showing scheduled','Toured','Second showing','Watch list','Offer','Under contract','Closed','Rejected','Offer lost','Off market'],offers:['Drafting','Submitted','Countered','Accepted','Rejected','Withdrawn']};},
    async saveShowing(row){if(!remote.on)return offline;const res=await mutate('showing.save',row);await pull();return res;},
    async deleteShowing(id){if(!remote.on)return offline;const res=await mutate('showing.delete',{id});await pull();return res;},
    async showingsSeen(leadId){if(!remote.on)return offline;(remote.showings||[]).forEach(h=>{if(h.leadId===leadId)h.buyerNew=false;});return mutate('showing.seen',{leadId});},
    async pushAction(action,payload){if(!remote.on)return offline;return mutate(action,payload||{});},
    qmiAction(action,payload){if(!remote.on)return offline;return mutate('qmi.'+action,payload||{});},
    nlAction(action,payload){if(!remote.on)return offline;return mutate('nl.'+action,payload||{});},
    agentRemarks(payload){if(!remote.on)return offline;return mutate('listing.agentRemarks',payload||{});},
    // ARM records (Dec 27, 2026): arm.list / arm.extract / arm.save / arm.delete / arm.file, admins only.
    arm(action,payload){if(!remote.on)return offline;return mutate('arm.'+action,payload||{});},
    // Branding (Dec 27, 2026): brand.get / brand.save / brand.upload / brand.reset, admins only.
    brand(action,payload){if(!remote.on)return offline;return mutate('brand.'+action,payload||{});},
    listingHistory(payload){if(!remote.on)return offline;return mutate('listing.history',payload||{});},
    /* Page access for buyers (Admin → Users → Pages): a buyer's own pages, and an admin's view of every buyer's. */
    myPages(){return remote.on?remote.myPages||[]:[];},
    shareablePages(){return remote.on?remote.shareablePages||[]:[];},
    userPages(id){return remote.on&&remote.userPages?remote.userPages[id]||[]:[];},
    async grantPages(userId,pages){if(!remote.on)return offline;const r=await mutate('pages.grant',{userId,pages});if(r&&r.ok&&remote.userPages){remote.userPages={...remote.userPages,[userId]:r.pages};}return r;},
    viewPage(page){if(!remote.on)return offline;return mutate('pages.view',{page});},
    async reactShowing(id,reaction,reason,comment){if(!remote.on)return offline;const res=await mutate('showing.react',{id,reaction,reason,comment});await pull();return res;},
    getVendors(kind){const all=remote.on&&remote.session?.role==='admin'?(remote.vendors||[]):[];return kind?all.filter(v=>v.kind===kind):all;},
    async saveVendor(row){if(!remote.on)return offline;const res=await mutate('vendor.save',row);await pull();return res;},
    async deleteVendor(id){if(!remote.on)return offline;remote.vendors=(remote.vendors||[]).filter(v=>v.id!==id);const res=await mutate('vendor.delete',{id});await pull();return res;},
    async vendorContacted(id){if(!remote.on)return offline;const res=await mutate('vendor.contacted',{id});await pull();return res;},
    getPartners(){return remote.on&&remote.session?.role==='admin'?(remote.partners||[]):[];},
    partnerChoices(){return remote.partnerChoices||{states:['NV','CA','AZ','UT','TX','FL'],listReports:['Yes','No','Not asked']};},
    async savePartner(row){if(!remote.on)return offline;const res=await mutate('partner.save',row);await pull();return res;},
    async deletePartner(id){if(!remote.on)return offline;remote.partners=(remote.partners||[]).filter(c=>c.id!==id);const res=await mutate('partner.delete',{id});await pull();return res;},
    async partnerContacted(id){if(!remote.on)return offline;const res=await mutate('partner.contacted',{id});await pull();return res;},
    getClosed(){return remote.on&&remote.session?.role==='admin'?(remote.closed||[]):[];},
    CLOSED_SIDES:['Buyer','Seller','Both'],CLOSED_FINANCING:['Cash','Loan','Assumable'],CLOSED_RATE_TYPES:['Fixed','ARM'],CLOSED_BUYDOWNS:['None','1-0','2-1','3-2-1','Permanent'],
    async saveClosed(row){if(!remote.on)return offline;const res=await mutate('closed.save',row);await pull();return res;},
    async deleteClosed(id){if(!remote.on)return offline;remote.closed=(remote.closed||[]).filter(c=>c.id!==id);const res=await mutate('closed.delete',{id});await pull();return res;},
    /* ---------- Builder Deals (New Construction page) ---------- */
    getDeals(){return remote.on?(remote.deals||[]):[];},
    DEAL_TYPES:['Rate buy-down','Closing-cost credit','Price reduction','Design or upgrade credit','Lot premium waived','Other'],
    async saveDeal(deal){if(!remote.on)return offline;const res=await mutate('deal.save',deal);await pull();return res;},
    async deleteDeal(id){if(!remote.on)return offline;remote.deals=(remote.deals||[]).filter(d=>d.id!==id);const res=await mutate('deal.delete',{id});await pull();return res;},
    /* ---------- CRM (admin only; the worker refuses everyone else) ---------- */
    LEAD_TYPES:['Buyer','Seller','Buyer & seller','Renter','Investor'],
    TRANSACTION_TYPES:['Home','Loan','Both Home and Loans'],
    NOTE_KINDS:[['call','Call'],['email','Email'],['text','Text'],['meeting','Meeting'],['note','Note']],
    NOTE_OUTCOMES:{call:['Connected','Left voicemail','No answer','Wrong number'],email:['Sent','Replied','Bounced'],text:['Sent','Replied'],meeting:['Completed','Rescheduled','No-show'],note:[]},
    async leadDetail(id){if(!remote.on)return offline;return mutate('lead.detail',{id});},
    async linkLead(id,otherId,relationship){if(!remote.on)return offline;const res=await mutate('lead.link',{id,otherId,relationship});await pull();return res;},
    async unlinkLead(linkId){if(!remote.on)return offline;const res=await mutate('lead.unlink',{linkId});await pull();return res;},
    async updateLead(id,patch){if(!remote.on)return offline;const l=(remote.leads||[]).find(x=>String(x.id)===String(id));if(l)Object.assign(l,patch);const res=await mutate('lead.update',{id,...patch});await pull();return res;},
    async bulkLeads(ids,patch){if(!remote.on)return offline;const res=await mutate('lead.bulk',{ids:[...ids],...patch});await pull();return res;},
    async deleteAllLeads(confirm){if(!remote.on)return offline;const res=await mutate('lead.deleteAll',confirm?{confirm}:{});if(res&&res.ok&&!res.preview)await pull();return res;},
    async createLead(input,{refresh=true}={}){if(!remote.on)return offline;const res=await mutate('lead.create',input);if(res&&res.ok===false&&/already exists/.test(res.error||'')){const e=String(input.email||'').trim().toLowerCase(),d=(remote.leads||[]).find(l=>String(l.email||'').toLowerCase()===e);if(d)res.duplicateId=d.id;}if(refresh&&res&&res.ok!==false)await pull();return res;},
    async refreshCrm(){if(remote.on)await pull();},
    async deleteLead(id){if(!remote.on)return offline;remote.leads=(remote.leads||[]).filter(x=>String(x.id)!==String(id));const res=await mutate('lead.delete',{id});await pull();return res;},
    async addNote(leadId,input){if(!remote.on)return offline;const res=await mutate('note.add',{leadId,...input});await pull();return res;},
    async deleteNote(id){if(!remote.on)return offline;return mutate('note.delete',{id});},
    setLeadStatus(id,status){if(!remote.on)return;remote.leads.forEach(l=>{if(String(l.id)===String(id))l.status=status});mutate('lead.status',{id,status});},
    localDay,
    track(type,data={}){if(!remote.on)return;const row={type,...data,clientId:data.clientId||clientId(),at:new Date().toISOString()};remote.events.push(row);const {type:eventType,at,...rest}=row;mutate('event.add',{type:eventType,data:rest,at});},
    getEvents(){return remote.on?remote.events:[];},
    getAnalytics(days=30){const today=new Date(),out=[],real=this.getEvents(),realBy={},leadsBy={};
      real.forEach(e=>{const k=localDay(e.at);if(!k)return;const bucket=realBy[k]=realBy[k]||{views:0,searches:0,saves:0,people:new Set()};if(e.type==='view'){bucket.views++;bucket.people.add(e.clientId||('view-'+e.at));}if(e.type==='search')bucket.searches++;if(e.type==='favorite')bucket.saves++;});
      // QA issue CHR-08 (Dec 28, 2026): only leads from the website count (not imported contacts, closed loans or lost clients), so conversion can't pass 100%.
      this.getLeads().forEach(l=>{if(l.fromSite===false||l.sample)return;const k=localDay(l.submittedAt);if(k)leadsBy[k]=(leadsBy[k]||0)+1;});
      for(let i=days*2-1;i>=0;i--){const d=new Date(today.getFullYear(),today.getMonth(),today.getDate()-i),k=localDay(d),r=realBy[k]||{views:0,searches:0,saves:0,people:new Set()};out.push({date:k,visitors:r.people.size,views:r.views,searches:r.searches,saves:r.saves,leads:leadsBy[k]||0});}
      return out;},
    exportAll(){const tables=DataPorts.db.tables();const T=DataPorts.trestleRecords?DataPorts.trestleRecords():{Property:[],Member:[]},S=DataPorts.trestleSchema||{Property:[],Member:[]},TYPES={S:'String',SLS:'Pick list (single)',SLM:'Pick list (multi)',N:'Number',B:'Boolean',D:'Date',T:'Timestamp',R:'Expandable resource',C:'Expandable collection'},schemaRows=(res,fields)=>fields.map((f,i)=>({resource:res,position:i+1,field:f.name,type:TYPES[f.type]||f.type,expandOnly:f.type==='R'||f.type==='C'}));return {closed_homes:(remote.on&&remote.session?.role==='admin'?(remote.closed||[]):[]).map(c=>({'Lead ID':c.leadId,'First Name':c.firstName,'Last Name':c.lastName,'Buyer/Seller':c.side,'Builder':c.builder,'Sale Price':c.salePrice,'Address':c.address,'Cash/Loan/Assumable':c.financing,'Note Rate':c.noteRate,'Buydown':c.buydown,'Loan Term':c.loanTerm,'Fixed/ARM':c.rateType,'Lender':c.lender,'Close Date':c.closeDate,'Year':c.year})),closed_loan_payments:(remote.on&&remote.session?.role==='admin'?(remote.loanPays||[]):[]).map(p=>({'Closed Loans ID':p.closedLoanId,'Lead ID':p.leadId,'First Name':p.firstName,'Last Name':p.lastName,'Address':p.address,'Loan Amount':p.loanAmount,'NDC/Broker Channel/LF':p.channel,'W2/1099/LF':p.employment,'Broker/Lender Comp (+)':p.lenderComp,'UW Fee (-)':p.uwFee,'Lender Credit (-)':p.lenderCredit,'Net Comp':p.netComp,'Broker Comp (-)':p.brokerComp,'3rd Party Services (-)':p.thirdParty,'Tri Valley Processing Fee (-)':p.tvFee,'Admin Fee (W2) (-)':p.adminFee,'Final Compensation':p.finalComp,'Credit Report Paid By':p.creditPaidBy,'Appraisal Paid By':p.appraisalPaidBy,'Credit Report Fee (+)':p.creditReportFee,'Appraisal Fee (+)':p.appraisalFee,'VOE (+)':p.voeFee,'Processing Fee Paid by Borrower (+)':p.borrowerProcessingFee,'Final Reimbursement':p.reimbursement,'Jana Payment Status':p.janaStatus,'Jana Payment Comments':p.janaComments,'Net %':p.netPct,'After Tax Amount':p.afterTax,'% of Payment':p.paymentPct,'Neetha Payment':p.neethaPayment,'Neetha Payment Status':p.neethaStatus,'Neetha Pay Date':p.neethaDate,'Neetha Payment Comments':p.neethaComments})),closed_home_payments:(remote.on&&remote.session?.role==='admin'?(remote.payments||[]):[]).map(p=>({'Closed Home ID':p.closedHomeId,'Lead ID':p.leadId,'First Name':p.firstName,'Last Name':p.lastName,'Address':p.address,'Purchase Price':p.purchasePrice,'Gross Commission $':p.grossCommission,'Gross Commission %':p.grossPct,'Commission Incentive $':p.incentive,'Commission Incentive %':p.incentivePct,'Net Commission $':p.netCommission,'Net Commission %':p.netPct,'Jana-Payment Status':p.janaStatus,'Jana-Payment Comments':p.janaComments,'Tax %':p.taxPct,'After Tax Amount':p.afterTax,'Neetha Commission %':p.neethaPct,'Neetha Commission $':p.neethaCommission,'Neetha Payment Status':p.neethaStatus,'Neetha Payment Date':p.neethaDate,'Neetha Payment Comments':p.neethaComments})),closed_loans:(remote.on&&remote.session?.role==='admin'?(remote.loans||[]):[]).map(c=>({'Lead ID':c.leadId,'First Name':c.firstName,'Last Name':c.lastName,'Internal Loan Number':c.internalLoanNo,'External Loan Number (Lender)':c.externalLoanNo,'Loan Officer':c.loanOfficer,'Company':c.company,'Lender':c.lender,'Realtor':c.realtor,'Realtor Phone':c.realtorPhone,'Realtor Email':c.realtorEmail,'State':c.state,'City':c.city,'County':c.county,'Zip Code':c.zip,'Property Address':c.address,'Interest Rate':c.interestRate,'Sale Price':c.salePrice,'Appraised Value':c.appraisedValue,'Current Market Value':c.currentValue,'Down Payment':c.downPayment,'Loan Amount':c.loanAmount,'Outstanding Loan Amount':c.outstandingBalance,'Current LTV':c.ltv,'MI Payment':c.miPayment,'Loan Type':c.loanType,'Loan Purpose':c.loanPurpose,'Occupancy Type':c.occupancy,'House Structure':c.structure,'Loan Term':c.loanTerm,'Buydown Type':c.buydown,'Closing/Signing Date':c.closingDate,'Funding Date':c.fundingDate,'Year':c.year})),builder_rate_offers:(remote.on&&remote.session?.role==='admin'&&remote.builderRates?remote.builderRates.offers:[]).map(o=>({'Builder':o.builder,'Lender':o.lender,'Offer':o.title,'Program':o.program,'Term':o.term,'Rate Type':o.rateType,'Buydown':o.buydown,'Rate':o.rate,'Year 1 Rate':o.year1Rate,'APR':o.apr,'Closing Cost Credit':o.closingCredit,'Homes':o.homeType,'Communities':o.communities,'Conditions':o.conditions,'Starts':o.effectiveDate,'Ends (Sign By)':o.endDate,'Close By':o.closeBy,'Status':o.status,'Verified By':o.verifiedBy,'Found By':o.foundBy,'Last Seen':o.lastSeen,'Source':o.sourceUrl})),lost_loans:(remote.on&&remote.session?.role==='admin'?(remote.lost||[]):[]).map(c=>({'Lost ID':c.id,'Lead ID':c.leadId,'First Name':c.firstName,'Last Name':c.lastName,'Lender':c.lender,'Their Loan Officer':c.loanOfficer,'Realtor':c.realtor,'Property Address':c.address,'City':c.city,'State':c.state,'Zip Code':c.zip,'Interest Rate':c.interestRate,'Buydown Type':c.buydown,'Loan Term':c.loanTerm,'Fixed/ARM':c.rateType,'Loan Type':c.loanType,'Loan Purpose':c.loanPurpose,'Occupancy Type':c.occupancy,'House Structure':c.structure,'Sale Price':c.salePrice,'Current Market Value':c.currentValue,'Loan Amount':c.loanAmount,'Outstanding Loan Amount':c.outstandingBalance,'MI Payment':c.miPayment,'Credit Score':c.creditScore,'Closing Date':c.closingDate,'Why We Lost It':c.lostReason,'Date We Lost It':c.lostDate,'Notes':c.notes})),refi_opportunities:(remote.on&&remote.session?.role==='admin'&&remote.refi?remote.refi.rows:[]).map(r=>({'Record':r.refId,'Source':r.source,'Lead ID':r.leadId,'Name':r.name,'Status':r.status,'Hidden':r.hidden||'','Loan Type':r.productType,'Term':r.productTerm,'Their Rate':r.noteRate,'Current Rate (buydown)':r.currentRate,'Today Rate':r.todayRate,'Rate Drop':r.rateDrop,'Balance':r.balance,'Balance Estimated':r.balanceEstimated?'Yes':'No','Current P&I':r.currentPI,'New P&I':r.newPI,'Monthly Savings':r.savings,'Closing Costs':r.closingCost,'Break-even Months':r.breakeven,'Flags':(r.flags||[]).map(f=>f.text).join('; '),'Address':r.address})),refi_rates:(remote.on&&remote.session?.role==='admin'&&remote.refi?remote.refi.history:[]).map(r=>({'Loan Type':r.loanType,'Term':r.term,'Rate':r.noteRate,'Points':r.points,'Buydown':r.buydown,'Year 1':r.years[0],'Year 2':r.years[1],'Year 3':r.years[2],'Year 4':r.years[3],'Effective Date':r.effectiveDate,'Note':r.note,'Saved By':r.createdBy,'Saved At':r.createdAt})),trestle_properties:T.Property,trestle_members:T.Member,trestle_schema_property:schemaRows('Property',S.Property),trestle_schema_member:schemaRows('Member',S.Member),assumable_data:tables.assumable_data,custom_categories:tables.custom_categories,custom_fields:tables.custom_fields,custom_values:tables.custom_values,listings:[...listings,...soldListings].map(h=>({id:h.id,listingKey:h.listingKey,name:h.name,city:h.city,price:h.price,status:h.status,assumable:h.assumable,assumableRate:h.assumableRate,loanBalance:h.loanBalance,downPayment:h.downPayment,rentalRestrictions:h.rentalRestrictions,loanTermMonths:h.loanTermMonths,loanType:h.loanType})),users:this.getUsers(),leads:this.getLeads(),tasks:this.getTasks().map(t=>({...t,runningNotes:(t.runningNotes||[]).map(n=>`${n.at}${n.by?' ('+n.by+')':''}: ${n.text}`).join('\n')})),savedSearches:this.getSavedSearches(),alerts:this.getAlerts(),favorites:this.getFavorites(),events:this.getEvents()};},
    resetDemoData(confirm){if(remote.on)fetch('/api/reset',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm})}).then(r=>r.json()).then(r=>{if(r&&r.ok===false)alert(r.error);else location.reload();});}
  });
  DataPorts.sessionReady.then(ok=>{
    if(!ok||!DataPorts.sessionChecked)return;
    if(DataPorts.sessionUser)rememberUser(DataPorts.sessionUser);
    else if(remote.session)rememberUser(null);
    window.dispatchEvent(new Event('sos-session'));
  });
  DataPorts.ready.then(connected=>{
    if(!connected||!DataPorts.remoteState)return;
    const s=DataPorts.remoteState;
    remote.on=true;applyDropdowns(s);remote.smsReady=!!s.smsReady;remote.myPages=s.myPages||[];remote.userPages=s.userPages||null;remote.shareablePages=s.shareablePages||null;remote.adminMenu=s.adminMenu||null;remote.crmLayout=s.crmLayout||null;remote.layouts=s.layouts||{};remote.users=s.users;remote.leads=s.leads;remote.favorites=s.favorites||[];remote.searches=s.savedSearches||[];remote.alerts=s.alerts||[];remote.events=s.events||[];remote.tasks=s.tasks||[];remote.deletedTasks=s.deletedTasks||[];remote.taskAudit=s.taskAudit||[];remote.deals=s.builderDeals||[];remote.dealTypes=s.dealTypes||[];remote.closed=s.closedHomes||[];remote.partners=s.realtorPartners||[];remote.vendors=s.vendors||[];remote.showings=s.showings||[];remote.showingChoices=s.showingChoices||null;remote.partnerChoices=s.partnerChoices||null;remote.loans=s.closedLoans||[];remote.lost=s.lostLoans||[];remote.refi=s.refi||null;remote.builderRates=s.builderRates||null;if(s.user)rememberUser(s.user);else if(DataPorts.sessionChecked&&!DataPorts.sessionUser)rememberUser(null);takeAutomation(s);
    rebuild();
    window.dispatchEvent(new Event('sos-session'));
  });
})();
