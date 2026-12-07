package api

// pageRequest — Spring PageRequest.of 검증(400 C002 + 같은 영문 메시지)
func pageRequest(page, size int64) (skip, take int64) {
	if page < 0 {
		panic(badInput("Page index must not be less than zero"))
	}
	if size < 1 {
		panic(badInput("Page size must not be less than one"))
	}
	return page * size, size
}

func unsorted() O { return obj("empty", true, "sorted", false, "unsorted", true) }

// springPage — Spring PageImpl을 Jackson이 직렬화한 모양(키 순서까지)
func springPage[T any](content []T, page, size, total int64) O {
	totalPages := (total + size - 1) / size
	if content == nil {
		content = []T{}
	}
	return obj("content", content,
		"pageable", obj("pageNumber", page, "pageSize", size, "sort", unsorted(), "offset", page*size, "paged", true, "unpaged", false),
		"totalPages", totalPages, "totalElements", total, "last", page+1 >= totalPages, "size", size, "number", page, "sort", unsorted(),
		"numberOfElements", len(content), "first", page == 0, "empty", len(content) == 0)
}

// membersByIDs — id → 회원
func membersByIDs(c *Ctx, ids []int64) map[int64]*MMembers {
	out := map[int64]*MMembers{}
	if len(ids) == 0 {
		return out
	}
	ms := all[MMembers](c, `SELECT * FROM members WHERE id = ANY($1)`, ids)
	for i := range ms {
		out[ms[i].Id] = &ms[i]
	}
	return out
}
