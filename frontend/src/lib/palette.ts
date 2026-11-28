// Stable neutral shades keep charts legible without introducing accent colors.
export function languageColor(language:string){
 const names=['TypeScript','JavaScript','Python','Rust','Go','HTML','CSS','Java','Swift','Kotlin','Ruby','PHP','Vue']
 const shades=['#eeeeee','#a6a6a6','#707070','#cecece','#8a8a8a','#555555','#bdbdbd','#959595','#dedede','#626262','#ababab','#7d7d7d','#c6c6c6']
 const index=names.indexOf(language)
 return shades[index<0?6:index]
}
