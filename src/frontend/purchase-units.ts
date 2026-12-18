'use strict';
// Pack/count units offered for buying and receipts. With the v1.5 unit registry loaded this is every
// non-measured registry unit (VI stored label); the original ten stay first so older lists keep their order.
const BUYING_UNITS=[...new Set(['cái','miếng','bó','gói','hộp','khay','túi','chai','con','quả',...(typeof UNIT_REGISTRY!=='undefined'?UNIT_REGISTRY.filter(u=>u.dim!=='mass'&&u.dim!=='volume').map(u=>u.vi):[])])];
function validPurchaseUnitRecord(p){return !!p&&typeof p==='object'&&!Array.isArray(p)&&typeof p.unit==='string'&&p.unit.trim().length>0&&p.unit.length<=40&&Number.isFinite(p.amount)&&p.amount>=0&&p.amount<=1e6&&(p.basePerUnit===null||Number.isFinite(p.basePerUnit)&&p.basePerUnit>0&&p.basePerUnit<=1e6)&&(p.pricePerUnit===null||Number.isFinite(p.pricePerUnit)&&p.pricePerUnit>=0&&p.pricePerUnit<=1e6)&&(p.note===undefined||typeof p.note==='string'&&p.note.length<=150)}
function validUnitState(s){if(!s||typeof s!=='object')return false;if(s.purchaseUnitPreferences!==undefined&&(!s.purchaseUnitPreferences||typeof s.purchaseUnitPreferences!=='object'||Array.isArray(s.purchaseUnitPreferences)||!Object.entries(s.purchaseUnitPreferences).every(([id,p])=>Object.hasOwn(INGREDIENTS,id)&&validPurchaseUnitRecord(p))))return false;for(const w of Object.values(s.weeks||{})){if(w.buyingUnits!==undefined){if(!w.buyingUnits||typeof w.buyingUnits!=='object'||Array.isArray(w.buyingUnits))return false;for(const [scope,rows]of Object.entries(w.buyingUnits)){if(!/^\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/.test(scope)||!rows||typeof rows!=='object'||Array.isArray(rows)||!Object.entries(rows).every(([id,p])=>Object.hasOwn(INGREDIENTS,id)&&validPurchaseUnitRecord(p)))return false}}if(w.unitBought!==undefined&&(!w.unitBought||typeof w.unitBought!=='object'||Array.isArray(w.unitBought)||!Object.values(w.unitBought).every(rows=>rows&&typeof rows==='object'&&!Array.isArray(rows)&&Object.entries(rows).every(([id,v])=>Object.hasOwn(INGREDIENTS,id)&&typeof v==='string'&&v.length<1000))))return false}if(!validCustomUnits(s.customUnits))return false;if(!Array.isArray(s.pantry))return false;return s.pantry.every(p=>p.purchase===undefined||validPurchaseUnitRecord(p.purchase))}
function purchaseUnitOptions(s,id){return [...new Set([...BUYING_UNITS,s.purchaseUnitPreferences?.[id]?.unit,...Object.values(s.weeks||{}).flatMap(w=>Object.values(w.buyingUnits||{}).map(rows=>rows[id]?.unit))].filter(Boolean))]}
function buyingUnitFactor(id,p){if(!p)return null;if(p.unit===INGREDIENTS[id][1])return 1;return p.basePerUnit||null}
function unitSignature(p){return JSON.stringify([p.unit,p.amount,p.basePerUnit,p.pricePerUnit,p.note||''])}
function setBuyingUnits(week,start,end,id,p){if(!Object.hasOwn(INGREDIENTS,id)||!validPurchaseUnitRecord(p))throw Error('Đơn vị hoặc số lượng mua chưa hợp lệ.');const factor=buyingUnitFactor(id,p);if(INGREDIENTS[id][1]==='quả'&&factor&&!Number.isInteger(p.amount*factor))throw Error('Lượng quy đổi sang quả cần là số nguyên.');/* v1.7.19 audit C16: a counted buying unit (con, bó, túi, hộp …) is bought whole */if(typeof wholeCountUnit==='function'&&wholeCountUnit(p.unit)&&!Number.isInteger(p.amount))throw Error(typeof tr==='function'?tr(`Số ${p.unit} cần là số nguyên.`,`The number of ${p.unit} needs to be a whole number.`):`Số ${p.unit} cần là số nguyên.`);week.buyingUnits??={};week.buyingUnits[purchaseScope(start,end)]??={};week.buyingUnits[purchaseScope(start,end)][id]=clone(p);if(week.quantities?.[purchaseScope(start,end)])delete week.quantities[purchaseScope(start,end)][id];markBought(week,start,end,id,0);if(week.unitBought?.[purchaseScope(start,end)])delete week.unitBought[purchaseScope(start,end)][id]}
function buyingDisplay(row){return row.purchase?`${typeof decimalComma==='function'?decimalComma(+row.purchase.amount.toFixed(2)):+row.purchase.amount.toFixed(2)} ${row.purchase.unit}`:fmtQty(row.qty||0,INGREDIENTS[row.id][1])}
function shoppingHasAmount(row){return row.purchase?row.purchase.amount>0:row.qty>0}
function applyBuyingUnits(s,w,start,end,row){const scope=purchaseScope(start,end),saved=w.buyingUnits?.[scope]?.[row.id],pref=s.purchaseUnitPreferences?.[row.id];let p=saved?clone(saved):null;if(!p&&!row.custom&&pref&&!['g','kg','ml','l','quả'].includes(pref.unit)){const factor=buyingUnitFactor(row.id,pref);if(factor)p={...clone(pref),amount:Math.ceil(row.suggested/factor)}}if(!p)return{...row,purchase:null,costKnown:INGREDIENTS[row.id][3]>0,quantityKnown:true};const factor=buyingUnitFactor(row.id,p),qty=factor?Math.round(p.amount*factor*10)/10:null,costKnown=p.pricePerUnit!==null||qty!==null&&INGREDIENTS[row.id][3]>0,cost=p.pricePerUnit!==null?p.amount*p.pricePerUnit:qty!==null?qty*INGREDIENTS[row.id][3]:0;return{...row,purchase:p,custom:!!saved||row.custom,qty,cost,costKnown,quantityKnown:qty!==null,estimated:factor!==null&&p.unit!==INGREDIENTS[row.id][1],bought:w.unitBought?.[scope]?.[row.id]===unitSignature(p)&&p.amount>0}}
function setShoppingBought(w,start,end,row,checked){w.boughtAt??={};if(checked)w.boughtAt[row.id]=new Date().toISOString();else delete w.boughtAt[row.id];if(row.purchase){w.unitBought??={};w.unitBought[purchaseScope(start,end)]??={};if(checked)w.unitBought[purchaseScope(start,end)][row.id]=unitSignature(row.purchase);else delete w.unitBought[purchaseScope(start,end)][row.id]}else markBought(w,start,end,row.id,checked?row.qty:0)}
// v1.7.10 (owner, 7 Nov 2026: “mua đồ xong bị mặc định cất là ngăn mát… bỏ vào tủ đông hay tủ khô tuỳ vào món”): each bought item gets
// its own place. Suggested: what the family chose for it last time, else dry goods → shelf, the rest → fridge.
const STORE_PLACES=['fridge','freezer','dry'],STORE_COLD_DRY=['egg','tofu','milk','yogurt','cream','butter','parmesan','mozzarella','feta','chickpea','whiteBean','kidneyBean'];
// v1.7.12 (owner, 8 Nov 2026 — “cất đồ đúng chỗ tự động”): meat, fish, seafood, fresh vegetables and chilled goods are never
// suggested for the dry shelf, whatever was remembered (a beef rib had been kept on “Tủ khô”). The name is read first, then the
// ingredient's group. Hardy vegetables (garlic, onion, potato, pumpkin) may stay on the shelf. A use-by date is suggested by kind
// and place; the family can change it. Stock already in the pantry is never moved by itself.
const STORE_SHELF_VEG=['garlic','onion','potato','pumpkin','sweetPotato','shallot'];
const STORE_SHELF_NAME=/\b(toi|hanh tay|hanh tim|hanh kho|khoai tay|khoai lang|bi do|garlic|onion|shallot|potato|pumpkin)\b/;
const STORE_USE_BY:Record<string,Record<string,number>>={meat:{fridge:2,freezer:90},veg:{fridge:5,freezer:60},chilled:{fridge:7,freezer:60},egg:{fridge:21}};
function storeNameKey(id){return ' '+String(INGREDIENTS[id]?.[0]||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]+/g,' ')+' '}
function storeFoodKind(id){if(id==='egg')return 'egg';const g=INGREDIENTS[id]?.[2],seeded=!/^family-ing-/.test(id)&&!!g&&g!=='other';/* built-in ingredients have a reliable group (the name guess reads “ca” in “cà chua” as fish) */if(seeded){if(g==='meat')return 'meat';if(STORE_COLD_DRY.includes(id))return 'chilled';if(g==='veg')return STORE_SHELF_VEG.includes(id)?'shelf-veg':'veg';return g}const guess=typeof guessFood==='function'?guessFood(INGREDIENTS[id]?.[0]):null;if(guess?.group==='meat'||(!guess&&g==='meat'))return 'meat';if(STORE_COLD_DRY.includes(id))return 'chilled';if(guess?.group==='veg'||(!guess&&g==='veg'))return STORE_SHELF_VEG.includes(id)||STORE_SHELF_NAME.test(storeNameKey(id))?'shelf-veg':'veg';if(g==='meat')return 'meat';return guess?.group||g||'other'}
function storeMustBeCold(id){return ['meat','veg','chilled','egg'].includes(storeFoodKind(id))}
function suggestUseBy(id,place,today=sydneyDate()){const d=STORE_USE_BY[storeFoodKind(id)]?.[place];return d?addDays(today,d):''}
function misplacedLots(s){return (s.pantry||[]).filter(p=>(p.qty>0||p.purchase?.amount>0)&&p.place==='dry'&&INGREDIENTS[p.ingredient]&&storeMustBeCold(p.ingredient))}
// v1.7.19 (audit A15 / B10 / C25): one rule for every way into the pantry (Tủ “Thêm thực phẩm”, putting away, barcode, receipt,
// voice): the place is suggested from the ingredient (the family's own choice first), and the use-by from the ingredient and place.
function pantryLotDefaults(s,id,today=sydneyDate()){const place=suggestStorePlace(s,id);return{place,expiry:suggestUseBy(id,place,today)}}
function suggestStorePlace(s,id){const m=s?.preferences?.storePlaces?.[id];if(STORE_PLACES.includes(m)&&!(m==='dry'&&storeMustBeCold(id)))return m;if(storeMustBeCold(id))return 'fridge';if(/^family-ing-/.test(id)||INGREDIENTS[id]?.[2]==='other'){const x=typeof guessFood==='function'?guessFood(INGREDIENTS[id]?.[0]):null;if(x)return x.place}const g=INGREDIENTS[id]?.[2];return (g==='dry'&&!STORE_COLD_DRY.includes(id))||g==='other'?'dry':'fridge'}
function storeShoppingPurchases(s,w,start,end,place,perItem=null,useBy=null){const rows=shopping(s,w,start,end).filter(r=>shoppingHasAmount(r)&&r.bought&&!r.skip&&!r.boughtByExtra/* v1.7.19: covered by a bought extra, which is put away itself */);if(perItem){s.preferences??={};s.preferences.storePlaces??={}}
 // v1.7.19 audit C11: a row a receipt already put in the pantry (a pack matched to a weighed receipt line) is not stored again
 const received=new Set((s.receipts||[]).flatMap((rc:any)=>rc?.reconciled?.scope===purchaseScope(start,end)&&Array.isArray(rc.reconciled.received)?rc.reconciled.received:[]));
 for(const r of rows){if(received.has(r.id)){delete w.bought[r.id];resetPurchaseQuantity(w,start,end,r.id);continue}const chosen=perItem&&STORE_PLACES.includes(perItem[r.id])?perItem[r.id]:null;if(chosen)s.preferences.storePlaces[r.id]=chosen;
  const p={id:uid(),ingredient:r.id,qty:r.qty||0,place:chosen||(perItem?suggestStorePlace(s,r.id):/^family-ing-/.test(r.id)&&typeof guessFood==='function'&&guessFood(INGREDIENTS[r.id][0])?(guessFood(INGREDIENTS[r.id][0]).place==='dry'?'dry':place):INGREDIENTS[r.id][2]==='dry'&&!STORE_COLD_DRY.includes(r.id)?'dry':place),expiry:''};if(!chosen&&p.place==='dry'&&storeMustBeCold(r.id))p.place='fridge';/* v1.7.14 (owner, 8 Nov 2026: “hôm qua vừa mới đi chợ rồi, cất đồ rồi mà tại sao vẫn hiện đồ để đi mua?”): a box / pack without a known weight covers what the list asked for when it is put away (marked as an estimate), so it leaves the list and is used when cooking */if(r.purchase&&!(r.qty>0)&&r.missing>0){p.qty=r.missing;p.qtyEstimated=true}{const e=useBy?.[r.id];p.expiry=typeof e==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e)?e:e===''?'':suggestUseBy(r.id,p.place)}if(r.purchase)p.purchase=clone(r.purchase);p.storedOn=sydneyDate();/* v1.7.14: a receipt scanned later links to this lot */pantryTouch(p);s.pantry.push(p);delete w.bought[r.id];resetPurchaseQuantity(w,start,end,r.id)}return rows.length}
// v1.7.14 (owner, 8 Nov 2026: “nhiều món trong pantry dù đã chọn tiếng anh mà không dịch”): the buying unit in English (1 bag, 2 packs)
function pantryUnitWord(unit:string,n:number){const en=typeof appLanguage!=='undefined'&&appLanguage==='en'&&typeof VOICE_UNIT_EN!=='undefined'?(VOICE_UNIT_EN as any)[unit]:null;return en?en[Math.abs(n)===1?0:1]:unit}
// v1.7.19 re-check (audit B19): a bought lot's amount is written like every other pantry amount (fmtQty): weight and volume
// units with 1 decimal (g, ml) or 2 (kg, l), counted units as whole numbers and quarters (2½ túi), never “2.37 túi”.
function pantryAmountText(n:number,unit:any){const t=pantryAmountRaw(n,unit);return typeof decimalComma==='function'?decimalComma(t):t}
function pantryAmountRaw(n:number,unit:any){const u=typeof findUnit==='function'?findUnit(unit):null,v=+n||0;if(u&&(u.dim==='mass'||u.dim==='volume'))return String(+v.toFixed(u.vi==='g'||u.vi==='ml'?1:2));return typeof fmtCount==='function'?fmtCount(Math.round(v*100)/100):String(+v.toFixed(2))}
function pantryBuyingDisplay(p){if(!p.purchase)return fmtQty(p.qty,INGREDIENTS[p.ingredient][1]);const n=+p.purchase.amount||0;return `${pantryAmountText(n,p.purchase.unit)} ${pantryUnitWord(p.purchase.unit,n)}`}
// v1.7.19 re-check (audit B19): one way to write a number of portions, as the meal cards do: at most 2 decimals, a decimal comma
// in Vietnamese (“3,15 suất”), a point in English. The word is “suất” / “portions” everywhere, as on the meal cards.
function portionNumber(n:any){const v=+(+n||0).toFixed(2);return typeof appLanguage!=='undefined'&&appLanguage==='en'?String(v):String(v).replace('.',',')}
// v1.7.19 re-check (audit B12): an amount the family typed in any unit (Tủ → Thêm thực phẩm, barcode scan), as a pantry lot.
// The ingredient's own unit → as typed; another weight or volume unit of the same kind (kg for g, l for ml) → converted; a unit
// with a known conversion (the family's own unit, the remembered buying unit, chục / tá) → a bought lot in that unit plus the
// converted amount; any other unit → a bought lot in that unit with the amount in the recipe unit unknown (no guessed grams,
// decisions.md “Unit picker, remaining places”, 12 Nov 2026). Returns null for an amount that is not above 0.
function pantryAmountInUnit(s:any,id:string,amount:any,unit:any){const base=INGREDIENTS[id]?.[1],a=+amount;if(!base||!(a>0)||a>1e6)return null;const u=String(unit??'').trim()||base;
 const fu=typeof findUnit==='function'?findUnit(u):null,fb=typeof findUnit==='function'?findUnit(base):null,r=(x:number)=>Math.round(x*1000)/1000;
 if(u===base||fu&&fb&&fu===fb)return{qty:a,purchase:null};
 if(fu&&fb&&(fu.dim==='mass'||fu.dim==='volume')&&fu.dim===fb.dim&&fu.factor>0&&fb.factor>0)return{qty:r(a*fu.factor/fb.factor),purchase:null};
 const stored=fu?fu.vi:u.slice(0,40),pref=s?.purchaseUnitPreferences?.[id],same=(x:any)=>typeof sameUnit==='function'?sameUnit(x,stored):x===stored;
 const per=(pref&&same(pref.unit)&&pref.basePerUnit>0?pref.basePerUnit:null)||(typeof customUnitFactor==='function'?customUnitFactor(s,id,stored):null)||fu?.fixed?.[base]||null;
 return{qty:per?r(a*per):0,purchase:{unit:stored,amount:a,basePerUnit:per,pricePerUnit:null,note:''}}}
/** Amount step for a pantry amount in this unit: g / ml by 0.1, kg / l by 0.01, counted units by ¼ (Henry, 13 Nov 2026: “Giữ bước ¼”). */
function pantryUnitStep(unit:any){const u=typeof findUnit==='function'?findUnit(unit):null;if(u&&(u.dim==='mass'||u.dim==='volume'))return u.vi==='g'||u.vi==='ml'?'0.1':'0.01';return '0.25'}
function pantryBuyingNote(p){if(!p.purchase)return'';if(p.qtyEstimated&&p.qty>0){const t=typeof tr==='function'?tr:(v:string)=>v;return t(`≈ ${fmtQty(p.qty,INGREDIENTS[p.ingredient][1])} · ước tính đủ cho các bữa đã lên lịch`,`≈ ${fmtQty(p.qty,INGREDIENTS[p.ingredient][1])} · estimated to cover the planned meals`)}const t2=typeof tr==='function'?tr:(v:string)=>v;return p.qty>0?t2(`≈ ${fmtQty(p.qty,INGREDIENTS[p.ingredient][1])} theo quy đổi đã nhập`,`≈ ${fmtQty(p.qty,INGREDIENTS[p.ingredient][1])} from the conversion entered`):t2('Chưa rõ khối lượng · chưa trừ được khỏi nhu cầu tính bằng '+INGREDIENTS[p.ingredient][1],'Weight not known yet · not taken off what the meals need in '+INGREDIENTS[p.ingredient][1])}
// v1.7.18 (owner, 12 Nov 2026: “lượng có rất nhiều nên cần thể hiện màn hình để chọn… Có nên cho lựa chọn tự cho thêm lượng vào không?”;
// pop-ups: “Gợi ý + Xem tất cả”, custom units with an optional conversion). Family-made buying units live in
// state.customUnits = [{id, name, base?, perBase?, ingredient?, createdAt, hidden?}] — one id-keyed list for the whole family
// (sync merges it by id like every keyed list). “1 name ≈ perBase base” is only what the family typed; without it a purchase
// stays as written and pantry/price maths treat the amount as unknown. A unit is never deleted (stored purchases keep it);
// hiding only takes it out of the suggestions.
const CUSTOM_UNIT_MAX=200;
function validCustomUnit(u:any){if(!u||typeof u!=='object'||Array.isArray(u))return false;if(typeof u.id!=='string'||!/^cu-[a-z0-9-]{1,48}$/.test(u.id))return false;if(typeof u.name!=='string'||!u.name.trim()||u.name.length>40)return false;
 const hasBase=u.base!==undefined&&u.base!==null,hasPer=u.perBase!==undefined&&u.perBase!==null;if(hasBase!==hasPer)return false;
 if(hasBase&&(typeof u.base!=='string'||!u.base.trim()||u.base.length>40||!Number.isFinite(u.perBase)||u.perBase<=0||u.perBase>1e6))return false;
 if(u.ingredient!==undefined&&(typeof u.ingredient!=='string'||!u.ingredient||u.ingredient.length>120))return false;
 if(typeof u.createdAt!=='string'||u.createdAt.length>40)return false;if(u.hidden!==undefined&&typeof u.hidden!=='boolean')return false;return true}
function validCustomUnits(list:any){if(list===undefined)return true;if(!Array.isArray(list)||list.length>CUSTOM_UNIT_MAX)return false;const ids=new Set();for(const u of list){if(!validCustomUnit(u)||ids.has(u.id))return false;ids.add(u.id)}return true}
const customUnitKey=(name:any)=>String(name??'').normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ');
function familyCustomUnits(s:any):any[]{return Array.isArray(s?.customUnits)?s.customUnits.filter(validCustomUnit):[]}
// v1.7.19 audit C18: a name made on two devices may be stored twice until the next sync; the copy with a conversion is used.
function customUnitByName(s:any,name:any){const k=customUnitKey(name);if(!k)return null;const all=familyCustomUnits(s).filter(u=>customUnitKey(u.name)===k);return all.find(u=>u.base!=null&&u.perBase!=null)||all[0]||null}
/** The id of a family unit comes from its name, so the same unit made on two devices is one item when they sync. */
function customUnitId(name:any){const k=customUnitKey(name),slug=k.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,36)||'u';let h=0x811c9dc5;for(let i=0;i<k.length;i++){h^=k.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}return 'cu-'+slug+'-'+h.toString(36)}
/** Saves a family unit (or returns the one with the same name; null for a name that is already an app unit). A conversion is added only when the family typed one;
 *  an existing conversion is never overwritten by a blank. Returns the stored record. */
function addCustomUnit(s:any,{name,base=null,perBase=null,ingredient=null,now=new Date().toISOString(),id=null}:any={}){const n=String(name??'').trim().replace(/\s+/g,' ');if(!n||n.length>40)throw Error(typeof tr==='function'?tr('Tên đơn vị cần từ 1 đến 40 ký tự.','A unit name needs 1 to 40 characters.'):'Tên đơn vị cần từ 1 đến 40 ký tự.');
 if(typeof findUnit==='function'&&findUnit(n))return null;/* a name the app already knows (túi lưới → túi) is that unit, not a new one */
 const conv=base&&Number.isFinite(+perBase)&&+perBase>0&&+perBase<=1e6?{base:String(base).slice(0,40),perBase:+perBase}:null;
 const found=customUnitByName(s,n);if(found){if(conv&&found.base==null){found.base=conv.base;found.perBase=conv.perBase}if(found.hidden)delete found.hidden;return found}
 s.customUnits=Array.isArray(s.customUnits)?s.customUnits:[];if(s.customUnits.length>=CUSTOM_UNIT_MAX)throw Error(typeof tr==='function'?tr('Nhà mình đã có quá nhiều đơn vị riêng; ẩn bớt trước khi thêm.','Your family already has too many units of its own.'):'Quá nhiều đơn vị riêng.');
 let rid=id||customUnitId(n);if(s.customUnits.some((u:any)=>u?.id===rid))rid=rid.slice(0,40)+'-'+Date.now().toString(36).slice(-6);const rec:any={id:rid,name:n,createdAt:now};if(conv){rec.base=conv.base;rec.perBase=conv.perBase}if(ingredient&&typeof ingredient==='string')rec.ingredient=ingredient.slice(0,120);s.customUnits.push(rec);return rec}
function setCustomUnitHidden(s:any,id:string,hidden:boolean){const u=familyCustomUnits(s).find(x=>x.id===id);if(!u)return false;if(hidden)u.hidden=true;else delete u.hidden;return true}
/** Conversion of a family unit into this ingredient's recipe unit, or null when the family gave none for that unit. */
function customUnitFactor(s:any,id:string,unit:any){const u=customUnitByName(s,unit),base=INGREDIENTS[id]?.[1];return u&&u.base!=null&&base&&u.base===base?u.perBase:null}
// What kind of thing an ingredient is, for the units suggested first. Name hints first (family ingredients have few
// groups), then the ingredient's group. Only decides the order of suggestions; it never changes amounts.
const UNIT_KIND_SUGGEST:Record<string,string[]>={meat:['kg','g','con','miếng','khay'],veg:['bó','kg','củ','cây','g','nắm'],fruit:['quả','kg','túi','hộp'],egg:['quả','vỉ','chục','hộp'],drink:['chai','lon','lốc','thùng'],dairy:['hộp','chai','l','ml'],sauce:['chai','lọ','ml','l'],dry:['gói','hộp','túi','kg','g','bao'],other:['cái','gói','hộp','túi']};
const UNIT_SOLD_BY_WEIGHT=new Set(['meat','veg','fruit','dry','other']),UNIT_SOLD_BY_VOLUME=new Set(['drink','dairy','sauce']);
function unitKindFor(id:string){const i=INGREDIENTS[id];if(!i)return 'other';const raw=' '+String(i[0]||'').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ')+' ',t=' '+String(i[0]||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]+/g,' ')+' ',has=(re:RegExp)=>re.test(t),base=i[1],g=i[2];
 if(id==='egg'||has(/ (trung|eggs?) /))return 'egg';
 if(has(/ (nuoc ngot|nuoc suoi|nuoc ep|nuoc tang luc|bia|beer|soda|coca|pepsi|sprite|fanta|juice|soft drinks?) /))return 'drink';
 /* peanut and sesame butter before dairy: “peanut butter” also holds the word “butter” */if(/ (bơ đậu phộng|bơ mè) /.test(raw)||has(/ (peanut butter) /))return 'dry';
 if(/ (bơ lạt|bơ nhạt|bơ mặn|bơ thực vật|bơ động vật|phô mai) /.test(raw)||has(/ (sua|milk|yogurt|yoghurt|cream|butter|margarine|pho mai|cheese|parmesan|mozzarella|feta) /))return 'dairy';
 if(/ (trái bơ|quả bơ|bơ trái) /.test(raw))return 'fruit';
 if(has(/ (nuoc mam|nuoc tuong|xi dau|dau an|dau hao|dau me|tuong ot|tuong|sot|xot|sauce|oil|giam|vinegar|mat ong|honey) /)||base==='ml'&&g==='dry')return 'sauce';
 if(base==='quả'&&g==='veg'||['apple','orange','avocado','lime','lemon','pineapple'].includes(id)||has(/ (tao|cam|chuoi|xoai|dua hau|nho|buoi|apple|orange|banana|lemon|lime|mango|grapes?|pears?) /))return 'fruit';
 if(g==='meat')return 'meat';if(g==='veg')return 'veg';
 const guess=typeof guessFood==='function'?guessFood(i[0]):null;if(guess?.group==='meat')return 'meat';if(guess?.group==='veg')return 'veg';if(g==='dry')return 'dry';return 'other'}
/** Can this ingredient be bought in `unit`? Weight units are offered for anything sold by weight, even when the recipe
 *  counts it (a chicken bought by the kilo); the conversion back to the recipe unit then stays unknown until the family
 *  enters one. Volume units only for drinks, milk and sauces. Family units always fit. */
function unitAllowedFor(id:string,unit:any){const base=INGREDIENTS[id]?.[1];if(!base||!unit)return false;const u=typeof findUnit==='function'?findUnit(unit):null;if(!u)return true;const b=findUnit(base),kind=unitKindFor(id);
 if(u.dim==='mass'||u.dim==='volume'){if(b?.dim===u.dim)return true;if(b?.dim==='mass'||b?.dim==='volume')return false;return u.dim==='mass'?UNIT_SOLD_BY_WEIGHT.has(kind):UNIT_SOLD_BY_VOLUME.has(kind)}
 if(u.fixed&&!u.fixed[base]&&b?.dim==='count')return false;return true}
function unitIsWeightOrVolume(unit:any){const u=typeof findUnit==='function'?findUnit(unit):null;return !!u&&(u.dim==='mass'||u.dim==='volume')}
/** The 6–8 buying units shown first for one ingredient: what this purchase uses now, the family's remembered unit,
 *  units this ingredient was bought in before, the recipe unit, weight units when it is sold by weight, the family's own
 *  units, units that suit the kind of ingredient, then units recently used on this device. Stored VI labels. */
function suggestedBuyingUnits(s:any,id:string,{current=null,recent=[],max=8}:any={}):string[]{const base=INGREDIENTS[id]?.[1];if(!base)return[];const kind=unitKindFor(id),b=typeof findUnit==='function'?findUnit(base):null,out:string[]=[];
 const canon=(x:any)=>{const u=typeof findUnit==='function'?findUnit(x):null;return u?u.vi:String(x??'').trim()};
 const hiddenCustom=(x:any)=>{const c=customUnitByName(s,x);return !!c&&!!c.hidden};
 const add=(x:any,force=false)=>{if(!x||x==='__custom'||out.length>=max)return;const v=canon(x);if(!v||v.length>40)return;if(out.some(y=>y===v||typeof sameUnit==='function'&&sameUnit(y,v)))return;if(!force&&(!unitAllowedFor(id,v)||hiddenCustom(v)))return;out.push(v)};
 const history:string[]=[];for(const w of Object.keys(s?.weeks||{}).sort().reverse())for(const rows of Object.values(s.weeks[w]?.buyingUnits||{}) as any[]){const u=rows?.[id]?.unit;if(u&&!history.includes(u))history.push(u)}
 const custom=familyCustomUnits(s).filter(u=>!u.hidden),linked=custom.filter(u=>u.ingredient===id||u.base===base&&base!=='g'&&base!=='ml');
 add(current,true);add(s?.purchaseUnitPreferences?.[id]?.unit,true);history.slice(0,2).forEach(x=>add(x));add(base,true);
 if(b?.dim==='mass')add('kg');else if(b?.dim==='volume')add('l');else{if(UNIT_SOLD_BY_WEIGHT.has(kind)&&kind!=='other'){add('kg');add('g')}else if(UNIT_SOLD_BY_VOLUME.has(kind)){add('l');add('ml')}}
 linked.forEach(u=>add(u.name));(UNIT_KIND_SUGGEST[kind]||UNIT_KIND_SUGGEST.other).forEach(x=>add(x));history.slice(2).forEach(x=>add(x));custom.forEach(u=>add(u.name));(recent||[]).forEach((x:any)=>add(x));
 for(const x of ['gói','túi','hộp','cái'])if(out.length<6)add(x);return out}
