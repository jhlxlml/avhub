import type {Media} from '../types/catalog';

export function previewEpisodeQueue(media:Media):Media[]{
 if(media.mediaType!=='series'&&media.mediaType!=='anime')return [];
 return media.seasons.flatMap(season=>season.episodes.map(episode=>({...media,id:episode.id,title:`${media.title} · ${season.number===0?'特别篇':`第 ${season.number} 季`} · ${episode.title}`,progress:episode.progress,watched:episode.watched,poster:episode.still||media.poster,backdrop:episode.still||media.backdrop,landscape:episode.still||media.landscape})));
}
