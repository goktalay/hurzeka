package main

import (
	"sync"
	"time"
)

// Oturumun ekran akışı: numaralı olaylar tek bir yerde durur. Hem uzaktan kontrol (siteye gönderen)
// hem de bilgisayardaki arayüz buradan kendi imlecine göre okur; böylece uzaktan kontrol kapalıyken de
// akış tutulur ve iki okuyucu birbirinin olaylarını yemez.
type feed struct {
	mu    sync.Mutex
	last  int           // son olayın numarası
	taken int           // okuyuculara verilmiş en büyük numara: bundan eskisine ekleme yapılmaz
	log   []fevent      // saklanan olaylar, eskiden yeniye
	size  int           // saklanan metinlerin toplam uzunluğu
	wake  chan struct{} // yeni olayda kapanır; bekleyenler yenisini alır
}

type fevent struct {
	n int
	e map[string]any
}

const (
	feedMaxEvents = 2500
	feedMaxBytes  = 2_500_000
)

func newFeed() *feed { return &feed{wake: make(chan struct{})} }

// Olayı akışa koyar. Arka arkaya gelen metin parçaları, henüz kimseye verilmemişse tek olayda birleşir.
func (f *feed) add(e map[string]any) {
	f.mu.Lock()
	defer f.mu.Unlock()
	text, _ := e["text"].(string)
	f.size += len(text)
	if n := len(f.log); e["type"] == "delta" && n > 0 && f.log[n-1].e["type"] == "delta" && f.log[n-1].n > f.taken {
		old, _ := f.log[n-1].e["text"].(string)
		f.log[n-1].e["text"] = old + text
	} else {
		f.last++
		f.log = append(f.log, fevent{f.last, e})
	}
	for len(f.log) > feedMaxEvents || (f.size > feedMaxBytes && len(f.log) > 50) {
		old, _ := f.log[0].e["text"].(string)
		f.size -= len(old)
		f.log = f.log[1:]
	}
	close(f.wake)
	f.wake = make(chan struct{})
}

// after numarasından sonraki olaylar ve son numara. Okunan olaylara artık ekleme yapılmaz.
func (f *feed) since(after int) ([]map[string]any, int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := []map[string]any{}
	last := after
	for _, x := range f.log {
		if x.n > after {
			out = append(out, x.e)
			last = x.n
		}
	}
	if last > f.taken {
		f.taken = last
	}
	return out, last
}

// Akıştaki son numara.
func (f *feed) head() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.last
}

// after numarasından yeni olay gelene ya da süre dolana kadar bekler.
func (f *feed) wait(after int, d time.Duration) {
	f.mu.Lock()
	if f.last > after {
		f.mu.Unlock()
		return
	}
	ch := f.wake
	f.mu.Unlock()
	select {
	case <-ch:
	case <-time.After(d):
	}
}

// after numarasından sonraki olaylar, numaralarıyla: gönderen imlecini tam yerinde ilerletir.
func (f *feed) sinceN(after int) []fevent {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := []fevent{}
	for _, x := range f.log {
		if x.n > after {
			out = append(out, x)
			if x.n > f.taken {
				f.taken = x.n
			}
		}
	}
	return out
}
