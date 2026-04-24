import { db } from './firebase-config.js';
import { collection, getDocs, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', () => {
    console.log("TuEduFin App Inicializada - Cargando Datos...");
    
    // Ejecutar la renderización de cada sección
    cargarNoticias();
    cargarResumenes();
    cargarTips();
    cargarGuias();
    cargarComparativas();
    cargarGlosario();
});

// 1. Renderizar Noticias
async function cargarNoticias() {
    const container = document.getElementById('news-container');
    
    try {
        // Consultar ordenado por los más recientes, límite de 4 artículos
        const q = query(collection(db, "noticias"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);
        
        // Si no hay datos (la base de datos está vacía)
        if(querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay noticias publicadas.</p>`;
            return;
        }

        container.innerHTML = ''; // Limpiar dummies html
        
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const id = doc.id;
            
            // Generar estructura Card
            const cardHTML = `
                <article class="glass-card news-card">
                    <div class="card-img" style="background-image: url('${data.imageUrl || 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&q=80&w=400'}');"></div>
                    <div class="card-body">
                        <span class="badge">${data.badge || 'Actualidad'}</span>
                        <h3>${data.title}</h3>
                        <p>${data.excerpt}</p>
                        <a href="articulo.html?id=${id}&type=noticias" class="read-more">Leer más <i class="fa-solid fa-arrow-right"></i></a>
                    </div>
                </article>
            `;
            container.innerHTML += cardHTML;
        });
        
    } catch (error) {
        console.error("Error al cargar Noticias:", error);
        container.innerHTML = `<p class="text-muted" style="color:red;">Error al conectar con la base de datos.</p>`;
    }
}

// 2. Renderizar Resúmenes Academicos
async function cargarResumenes() {
    const container = document.getElementById('summaries-container');
    
    try {
        // Consultar ordenado por los más recientes, límite de 4 resúmenes
        const q = query(collection(db, "resumenes"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);
        
        if(querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay resúmenes publicados.</p>`;
            return;
        }

        container.innerHTML = ''; // Limpiar
        
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const id = doc.id;
            
            const cardHTML = `
                <article class="glass-card summary-card">
                    <div class="card-body">
                        <span class="badge badge-purple">${data.badge || 'Estudio'}</span>
                        <h3>${data.title}</h3>
                        <p>${data.excerpt}</p>
                        <a href="articulo.html?id=${id}&type=resumenes" class="read-more">Estudiar tema <i class="fa-solid fa-arrow-right"></i></a>
                    </div>
                </article>
            `;
            container.innerHTML += cardHTML;
        });
        
    } catch (error) {
        console.error("Error al cargar Resúmenes:", error);
    }
}

// 3. Renderizar Tips Rápidos en el Sidebar (tipo tweet - sin URL propia para evitar Thin Content)
async function cargarTips() {
    const container = document.getElementById('tips-container');
    
    try {
        const q = query(collection(db, "tips"), orderBy("createdAt", "desc"), limit(6));
        const querySnapshot = await getDocs(q);
        
        if(querySnapshot.empty) {
            container.innerHTML = `
                <div class="tip-empty">
                    <span class="tip-empty-icon">💡</span>
                    <p>Pronto habrá tips financieros aquí.</p>
                </div>`;
            return;
        }

        container.innerHTML = ''; // Limpiar dummies
        let index = 0;
        
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            // Usar el icono guardado, o un emoji rotativo como fallback
            const fallbackIcons = ['💡','📈','💰','🏦','🎯','💳'];
            const icono = data.icono || fallbackIcons[index % fallbackIcons.length];
            const titulo = data.title || '';
            const consejo = data.consejo || data.excerpt || '';
            
            // Tarjeta tipo tweet: NO tiene href a página propia (evita Thin Content)
            const tipHTML = `
                <div class="tip-card" style="animation-delay: ${index * 0.08}s">
                    <div class="tip-icon-badge">${icono}</div>
                    <div class="tip-content">
                        ${titulo ? `<h4 class="tip-title">${titulo}</h4>` : ''}
                        <p class="tip-text">${consejo}</p>
                    </div>
                </div>
            `;
            container.innerHTML += tipHTML;
            index++;
        });
        
    } catch (error) {
        console.error("Error al cargar Tips:", error);
        container.innerHTML = `<p style="color:rgba(255,255,255,0.4); font-size:0.85rem;">No se pudieron cargar los tips.</p>`;
    }
}

// 4. Renderizar Guías Prácticas
async function cargarGuias() {
    const container = document.getElementById('guides-container');
    if(!container) return;
    
    try {
        const q = query(collection(db, "guias"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);
        
        if(querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay guías prácticas publicadas.</p>`;
            return;
        }

        container.innerHTML = '';
        
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const id = doc.id;
            
            const cardHTML = `
                <article class="glass-card summary-card">
                    <div class="card-body">
                        <span class="badge badge-purple">${data.tags || 'Guía Práctica'}</span>
                        <h3>${data.title}</h3>
                        <p>${data.excerpt}</p>
                        <a href="articulo.html?id=${id}&type=guias" class="read-more">Ver Guía <i class="fa-solid fa-arrow-right"></i></a>
                    </div>
                </article>
            `;
            container.innerHTML += cardHTML;
        });
        
    } catch (error) {
        console.error("Error al cargar Guías:", error);
        container.innerHTML = `<p class="text-muted" style="color:red;">Error al conectar con la base de datos.</p>`;
    }
}

// 5. Renderizar Comparativas
async function cargarComparativas() {
    const container = document.getElementById('comparisons-container');
    if(!container) return;
    
    try {
        const q = query(collection(db, "comparativas"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);
        
        if(querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay comparativas publicadas.</p>`;
            return;
        }

        container.innerHTML = '';
        
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const id = doc.id;
            
            const cardHTML = `
                <article class="glass-card summary-card">
                    <div class="card-body">
                        <span class="badge badge-purple">${data.tags || 'Comparativa'}</span>
                        <h3>${data.title}</h3>
                        <p>${data.excerpt}</p>
                        <a href="articulo.html?id=${id}&type=comparativas" class="read-more">Ver Comparativa <i class="fa-solid fa-arrow-right"></i></a>
                    </div>
                </article>
            `;
            container.innerHTML += cardHTML;
        });
        
    } catch (error) {
        console.error("Error al cargar Comparativas:", error);
        container.innerHTML = `<p class="text-muted" style="color:red;">Error al conectar con la base de datos.</p>`;
    }
}

// 6. Renderizar Glosario
async function cargarGlosario() {
    const container = document.getElementById('glossary-container');
    if(!container) return;
    
    try {
        const q = query(collection(db, "glosario"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);
        
        if(querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay términos en el glosario.</p>`;
            return;
        }

        container.innerHTML = '';
        
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const id = doc.id;
            
            const cardHTML = `
                <article class="glass-card summary-card">
                    <div class="card-body">
                        <span class="badge badge-purple">${data.tags || 'Glosario'}</span>
                        <h3>${data.title}</h3>
                        <p>${data.excerpt}</p>
                        <a href="articulo.html?id=${id}&type=glosario" class="read-more">Ver Término <i class="fa-solid fa-arrow-right"></i></a>
                    </div>
                </article>
            `;
            container.innerHTML += cardHTML;
        });
        
    } catch (error) {
        console.error("Error al cargar Glosario:", error);
        container.innerHTML = `<p class="text-muted" style="color:red;">Error al conectar con la base de datos.</p>`;
    }
}
